import React from 'react';
import { motion } from 'motion/react';
import { MessageCircle } from 'lucide-react';

export function FloatingMessengerButton() {
  const messengerUrl = 'https://m.me/977746092094010';

  return (
    <motion.a
      href={messengerUrl}
      target="_blank"
      rel="noreferrer"
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.96 }}
      className="fixed bottom-6 right-6 z-[9999] bg-[#1A1715] text-[#F8F6F1] border border-[#1A1715] px-4 py-3.5 rounded-sm shadow-lg hover:bg-[#C55221] hover:border-[#C55221] transition-colors flex items-center justify-center group"
      id="floating-messenger-button"
    >
      <MessageCircle className="w-5 h-5" />
      <span className="max-w-0 overflow-hidden group-hover:max-w-xs group-hover:ml-2.5 transition-all duration-200 font-display-impeccable text-xs font-semibold tracking-wider whitespace-nowrap">
        Message us
      </span>
    </motion.a>
  );
}
