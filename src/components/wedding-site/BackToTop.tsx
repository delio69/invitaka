import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowUp } from 'lucide-react';

export function BackToTop() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    let rafId = 0;

    const toggleVisibility = () => {
      rafId = 0;
      const scrolled = window.scrollY;
      const windowHeight = window.innerHeight;
      const fullHeight = document.documentElement.scrollHeight;
      const isNearBottom = scrolled + windowHeight > fullHeight - 100;
      const next = scrolled > 300 || isNearBottom;
      setIsVisible((prev) => (prev === next ? prev : next));
    };

    const scheduleToggle = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(toggleVisibility);
    };

    window.addEventListener('scroll', scheduleToggle, { passive: true });
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleToggle);
    };
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.button
          initial={{ opacity: 0, y: 20, scale: 0.8 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.8 }}
          onClick={scrollToTop}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 md:bottom-8 z-[100] p-4 bg-[var(--bg-color)]/90 backdrop-blur-sm border border-[var(--text-color)]/10 shadow-xl rounded-full text-[var(--text-color)] hover:text-[var(--accent-color)] hover:scale-110 active:scale-95 transition-all duration-300"
          aria-label="Back to top"
          style={{
            boxShadow: '0 10px 30px -10px rgba(0,0,0,0.1)'
          }}
        >
          <ArrowUp size={20} strokeWidth={2.5} />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
