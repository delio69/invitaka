import React, { useState } from 'react';
import { X, UploadCloud, Loader2, Check, Trash2 } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  mediaLibrary: string[];
  onSelect: (url: string | string[]) => void;
  onUpload: (file: File) => Promise<string>;
  multiSelect?: boolean;
  onDelete?: (url: string) => Promise<void>;
}

export function ImageLibraryModal({ isOpen, onClose, mediaLibrary, onSelect, onUpload, multiSelect = false, onDelete }: Props) {
  const [uploading, setUploading] = useState(false);
  const [selectedUrls, setSelectedUrls] = useState<string[]>([]);
  const [deletingUrls, setDeletingUrls] = useState<string[]>([]);

  if (!isOpen) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const url = await onUpload(file);
      onSelect(multiSelect ? [url] : url);
      onClose();
    } catch (error) {
      console.error("Library upload failed", error);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, url: string) => {
    e.stopPropagation();
    if (window.confirm("Are you sure you want to delete this image? It will be removed from your website database and your storage account (Cloudinary/Firebase).")) {
      setDeletingUrls(prev => [...prev, url]);
      try {
        if (onDelete) {
          await onDelete(url);
          // Remove from selected list if deleted
          setSelectedUrls(prev => prev.filter(u => u !== url));
        }
      } catch (error) {
        console.error("Failed to delete image", error);
        alert("Failed to delete image: " + (error instanceof Error ? error.message : String(error)));
      } finally {
        setDeletingUrls(prev => prev.filter(u => u !== url));
      }
    }
  };

  const toggleSelect = (url: string) => {
    if (multiSelect) {
      setSelectedUrls(prev => 
        prev.includes(url) ? prev.filter(u => u !== url) : [...prev, url]
      );
    } else {
      setSelectedUrls([url]);
    }
  };

  const isSelected = (url: string) => selectedUrls.includes(url);
  const isTemplate = (url: string) => url.includes('images.unsplash.com') || url.includes('/templates/') || url.includes('placeholder');

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose} />
      
      <div className="relative bg-white w-full max-w-4xl max-h-[85vh] rounded-none shadow-2xl flex flex-col overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="font-serif text-2xl text-slate-900">Media Library</h2>
            <p className="text-xs text-slate-400 uppercase tracking-widest mt-1">
              {multiSelect ? "Select one or more images" : "Select an existing image or upload a new one"}
            </p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-50 transition-colors rounded-full">
            <X size={20} className="text-slate-400" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {/* Upload Action Card */}
            <label className="relative aspect-square border-2 border-dashed border-slate-200 hover:border-orange-400 transition-colors cursor-pointer flex flex-col items-center justify-center gap-2 group">
              <input type="file" accept="image/*" onChange={handleUpload} className="hidden" disabled={uploading} />
              {uploading ? (
                <Loader2 size={24} className="text-orange-500 animate-spin" />
              ) : (
                <>
                  <UploadCloud size={24} className="text-slate-400 group-hover:text-orange-500 transition-colors" />
                  <span className="text-[10px] uppercase font-bold tracking-widest text-slate-500 group-hover:text-orange-500 underline">Upload New</span>
                </>
              )}
            </label>

            {/* Existing Images */}
            {mediaLibrary.map((url, index) => {
              const selected = isSelected(url);
              const isTempl = isTemplate(url);
              return (
                <div 
                  key={index} 
                  className={`relative aspect-square cursor-pointer group overflow-hidden border-2 transition-all ${selected ? 'border-orange-500' : 'border-transparent hover:border-slate-300'}`}
                  onClick={() => toggleSelect(url)}
                >
                  <img src={url} alt={`Media ${index}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  <div className={`absolute inset-0 bg-orange-500/10 transition-opacity ${selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-40'}`} />
                  {selected && (
                    <div className="absolute top-2 right-2 bg-orange-500 text-white p-1 rounded-full shadow-lg">
                      <Check size={12} />
                    </div>
                  )}
                  {multiSelect && selected && (
                    <div className="absolute bottom-2 right-2 bg-slate-900/80 text-white text-[8px] px-1.5 py-0.5 rounded-full font-bold">
                      {selectedUrls.indexOf(url) + 1}
                    </div>
                  )}
                  {!isTempl && onDelete && (
                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, url)}
                      disabled={deletingUrls.includes(url)}
                      className="absolute bottom-2 left-2 bg-rose-600 hover:bg-rose-700 text-white p-1.5 rounded-sm shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-[110] cursor-pointer"
                      title="Delete this image"
                    >
                      {deletingUrls.includes(url) ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Trash2 size={12} />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          
          {mediaLibrary.length === 0 && !uploading && (
            <div className="text-center py-12">
              <p className="text-slate-400 text-sm">No images in your library yet. Upload your first image above!</p>
            </div>
          )}
        </div>

        <div className="p-6 border-t border-slate-100 flex items-center justify-end gap-4">
          <button 
            onClick={onClose}
            className="px-6 py-3 text-xs uppercase font-bold tracking-widest text-slate-500 hover:text-slate-900 transition-colors"
          >
            Cancel
          </button>
          <button 
            onClick={() => {
              if (multiSelect) {
                if (selectedUrls.length > 0) {
                  onSelect(selectedUrls);
                  onClose();
                }
              } else {
                if (selectedUrls[0]) {
                  onSelect(selectedUrls[0]);
                  onClose();
                }
              }
            }}
            disabled={selectedUrls.length === 0}
            className="px-8 py-3 bg-slate-900 text-white text-xs uppercase font-bold tracking-widest hover:bg-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {multiSelect ? `Use ${selectedUrls.length} Selected` : 'Use Selected Image'}
          </button>
        </div>
      </div>
    </div>
  );
}
