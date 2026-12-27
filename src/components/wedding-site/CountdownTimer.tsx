import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

export function CountdownTimer({ targetDate }: { targetDate: number }) {
  // Wedding is on 3:00 PM (15:00:00) local time of the specified target date.
  // Falls back to July 11, 2026 at 3:00 PM (15:00:00) local time.
  const weddingTime = React.useMemo(() => {
    if (targetDate) {
      const d = new Date(targetDate);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 15, 0, 0).getTime();
    }
    return new Date(2026, 6, 11, 15, 0, 0).getTime();
  }, [targetDate]);

  // 1-hour grace period ends 1 hour and 1 minute later.
  const graceEndTime = React.useMemo(() => {
    return weddingTime + (1 * 60 * 60 * 1000) + (1 * 60 * 1000);
  }, [weddingTime]);

  const [now, setNow] = useState(new Date().getTime());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date().getTime());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Determine which phase we are in based on current time
  if (now >= graceEndTime) {
    // Phase 3: We're Married! (starting at 4:01 PM)
    return (
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
        className="w-full text-center py-8 select-none"
      >
        <h4 className="font-serif font-semibold text-3xl sm:text-4xl md:text-5xl text-slate-900 tracking-tight leading-snug mb-4">
          💍 We're Married!
        </h4>
        <p className="font-sans text-sm sm:text-base md:text-lg text-slate-500 leading-relaxed max-w-xl mx-auto">
          Thank you for being part of our love story and celebrating this unforgettable day with us. ❤️
        </p>
      </motion.div>
    );
  }

  if (now >= weddingTime) {
    // Phase 2: Today We Say "I Do"! (3:00 PM to 4:00 PM inclusive)
    return (
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
        className="w-full text-center py-8 select-none"
      >
        <h4 className="font-serif font-semibold text-3xl sm:text-4xl md:text-5xl text-slate-900 tracking-tight leading-snug mb-4">
          💍 Today We Say "I Do"!
        </h4>
        <p className="font-sans text-sm sm:text-base md:text-lg text-slate-500 leading-relaxed max-w-xl mx-auto">
          Our ceremony is now taking place. Thank you for celebrating this special day with us. ❤️
        </p>
      </motion.div>
    );
  }

  // Phase 1: Countdown
  // Ensure the countdown uses the weddingTime as its target for July 11, 2026 3:00 PM.
  const distance = Math.max(0, weddingTime - now);
  const timeLeft = {
    days: Math.floor(distance / (1000 * 60 * 60 * 24)),
    hours: Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
    minutes: Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60)),
    seconds: Math.floor((distance % (1000 * 60)) / 1000),
  };

  return (
    <div className="flex items-center justify-center gap-1.5 sm:gap-4 md:gap-6 py-8 select-none">
      {Object.entries(timeLeft).map(([unit, value], idx) => {
        const formattedVal = value.toString().padStart(2, '0');
        
        return (
          <React.Fragment key={unit}>
            <div className="flex flex-col items-center">
              {/* Modern Sophisticated Rounded Glass/Matte Card */}
              <div className="relative flex flex-col items-center justify-center bg-white/95 border border-slate-100/90 w-[68px] h-[74px] sm:w-[92px] sm:h-[98px] md:w-[108px] md:h-[114px] rounded-2xl shadow-[0_10px_35px_-8px_rgba(0,0,0,0.04)] group hover:shadow-[0_15px_45px_-8px_rgba(0,0,0,0.08)] hover:scale-[1.03] transition-all duration-300 overflow-hidden">
                
                {/* Fine Highlight Line at Top */}
                <div className="absolute top-0 inset-x-0 h-[1.5px] bg-gradient-to-r from-transparent via-slate-200/40 to-transparent" />
                
                {/* Digit container with transition */}
                <div className="relative h-[2rem] sm:h-[3rem] md:h-[3.5rem] overflow-hidden flex items-center justify-center z-10 w-full">
                  <AnimatePresence mode="popLayout">
                    <motion.span
                      key={formattedVal}
                      initial={{ y: 22, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -22, opacity: 0 }}
                      transition={{ type: "spring", stiffness: 220, damping: 25 }}
                      className="text-2xl sm:text-4xl md:text-5xl font-bold font-sans tracking-tight text-slate-900 leading-none antialiased select-none"
                    >
                      {formattedVal}
                    </motion.span>
                  </AnimatePresence>
                </div>

                {/* Soft glow bar at the bottom */}
                <div className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-orange-400 to-amber-500 opacity-60 group-hover:opacity-100 transition-opacity duration-300" />
              </div>

              {/* Elegant Modern Label */}
              <span className="text-[9px] md:text-[10px] uppercase tracking-[0.25em] font-extrabold text-slate-500 mt-3.5">
                {unit}
              </span>
            </div>

            {/* Subtle separator colon */}
            {idx < 3 && (
              <div className="flex flex-col justify-center items-center h-[74px] sm:h-[98px] md:h-[114px] text-slate-200 select-none">
                <span className="text-xl sm:text-2xl font-light mb-4 sm:mb-5">
                  :
                </span>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
