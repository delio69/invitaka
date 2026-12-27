import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Heart, X } from 'lucide-react';

interface WeddingCompletedModalProps {
  isOpen: boolean;
  onClose: () => void;
  coupleNames?: string;
  palette?: string[];
}

export function WeddingCompletedModal({ 
  isOpen, 
  onClose, 
  coupleNames = "We", 
  palette = [] 
}: WeddingCompletedModalProps) {
  
  // Clean up any extra spacer/char in couple names (e.g., "Rodel & Joyce" -> "Rodel & Joyce")
  const formattedCoupleNames = coupleNames.trim();
  
  // Use primary brand color from palette if available, fallback to elegant rose
  const brandColor = palette[2] || '#E1CCBE';
  const textColor = palette[3] || '#1E293B';

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center p-4">
          {/* Backdrop Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
            onClick={onClose}
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: 'spring', damping: 25, stiffness: 240 }}
            className="relative bg-white border border-slate-100/80 rounded-2xl max-w-lg w-full p-8 sm:p-10 md:p-12 shadow-[0_20px_50px_rgba(0,0,0,0.16)] text-center flex flex-col items-center overflow-hidden"
          >
            {/* Top Close Button */}
            <button
              onClick={onClose}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-full transition-all active:scale-95 cursor-pointer border-none bg-transparent"
              aria-label="Close"
            >
              <X size={18} />
            </button>

            {/* Elegant Icon Badge */}
            <div 
              className="w-16 h-16 rounded-full flex items-center justify-center mb-6"
              style={{ backgroundColor: `${brandColor}15`, color: brandColor }}
            >
              <Heart size={28} className="fill-current animate-pulse" />
            </div>

            {/* Display Heading */}
            <h3 className="font-serif font-bold text-3xl sm:text-4xl text-slate-900 leading-tight mb-4 select-none">
              💍 {formattedCoupleNames} Got Married!
            </h3>

            {/* Descriptive Body Text */}
            <p className="font-sans text-sm sm:text-base text-slate-500 leading-relaxed max-w-md mb-8 select-none">
              Thank you for being part of our love story and celebrating this unforgettable day with us. We are so incredibly grateful for your love and support. ❤️
            </p>

            {/* Premium Call to Action Button */}
            <button
              onClick={onClose}
              style={{ 
                backgroundColor: brandColor, 
                color: '#ffffff'
              }}
              className="w-full sm:w-auto min-w-[180px] py-3.5 px-7 rounded-xl font-sans text-xs uppercase font-extrabold tracking-widest transition-all hover:opacity-90 hover:shadow-lg active:scale-95 shadow-sm cursor-pointer border-none"
            >
              Enter Website
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
