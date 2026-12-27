import React, { createContext, useContext, useState, ReactNode } from 'react';
import { XCircle, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ErrorContextType {
  showError: (message: string) => void;
}

const ErrorContext = createContext<ErrorContextType | undefined>(undefined);

export const ErrorProvider = ({ children }: { children: ReactNode }) => {
  const [error, setError] = useState<string | null>(null);

  const showError = (message: string) => {
    setError(message);
    setTimeout(() => setError(null), 6000);
  };

  return (
    <ErrorContext.Provider value={{ showError }}>
      {children}
      <AnimatePresence>
        {error && (
          <div className="fixed top-4 right-4 z-[9999] max-w-sm w-full">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-sm flex items-start gap-3 shadow-lg"
            >
              <XCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div className="flex-1 text-sm font-medium">{error}</div>
              <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 p-0.5">
                <X size={16} />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </ErrorContext.Provider>
  );
};

export const useErrorNotification = () => {
  const context = useContext(ErrorContext);
  if (!context) throw new Error('useErrorNotification must be used within an ErrorProvider');
  return context;
};
