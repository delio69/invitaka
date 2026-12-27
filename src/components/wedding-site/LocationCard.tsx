import React from 'react';
import { motion } from 'motion/react';
import { MapPin, Clock } from 'lucide-react';

export interface LocationInfo {
  name: string;
  address: string;
  time: string;
  image: string;
  mapUrl: string;
}

export function LocationCard({ type, data }: { type: string; data: LocationInfo }) {
  const [isHovered, setIsHovered] = React.useState(false);

  return (
    <div className="flex flex-col space-y-6 group">
      <div className="relative overflow-hidden aspect-square shadow-xl group border border-[var(--text-color)]/10"
           onMouseEnter={() => setIsHovered(true)}
           onMouseLeave={() => setIsHovered(false)}>
        {/* Image */}
        <motion.img 
          src={data.image}
          alt={data.name}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          referrerPolicy="no-referrer"
        />
        
        {/* Map Overlay on Hover */}
        <motion.div 
          className="absolute inset-0 z-20 bg-[var(--bg-color)]"
          initial={{ opacity: 0 }}
          animate={{ opacity: isHovered ? 1 : 0 }}
          transition={{ duration: 0.4 }}
        >
          <iframe
            src={`https://www.google.com/maps?q=${encodeURIComponent(data.name + ' ' + data.address)}&output=embed`}
            width="100%"
            height="100%"
            style={{ border: 0 }}
            allowFullScreen={false}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="w-full h-full"
          />
          <div className="absolute top-4 right-4 bg-[var(--bg-color)]/90 backdrop-blur-sm p-4 text-[10px] tracking-[0.2em] uppercase font-bold text-[var(--text-color)] shadow-sm border border-[var(--text-color)]/10">
            Map View
          </div>
        </motion.div>

        {/* Hover Hint */}
        {!isHovered && (
          <div className="absolute bottom-6 left-6 z-10 bg-[var(--text-color)]/10 backdrop-blur-md border border-[var(--text-color)]/20 p-4 text-[10px] tracking-[0.2em] uppercase font-bold text-[var(--bg-color)]">
            Hover to Map
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-4 text-[var(--palette-2,var(--accent-color))]">
          <div className="h-px w-8 bg-[var(--palette-2,var(--accent-color))]/30" />
          <span className="text-[10px] uppercase tracking-[0.4em] font-bold text-[var(--palette-2,var(--accent-color))]">{type}</span>
        </div>
        
        <h3 className="font-serif text-xl md:text-2xl text-[var(--title-color)] text-left">{data.name}</h3>
        
        <div className="space-y-3 pt-2 text-left">
          <div className="flex items-start gap-4 text-[var(--text-color)] text-left opacity-100">
            <MapPin size={18} className="mt-1 shrink-0 text-[var(--palette-2,var(--accent-color))]" />
            <p className="text-sm font-normal leading-relaxed tracking-wide text-left">{data.address}</p>
          </div>
          <div className="flex items-center gap-4 text-[var(--text-color)] text-left opacity-100">
            <Clock size={18} className="shrink-0 text-[var(--palette-2,var(--accent-color))]" />
            <p className="text-sm font-normal tracking-wide text-left">{data.time}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
