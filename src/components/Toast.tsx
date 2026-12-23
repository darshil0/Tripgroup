import { useEffect } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '../lib/utils';

export type ToastType = 'info' | 'success' | 'error';

export interface ToastMessage {
  message: string;
  type?: ToastType;
}

export function Toast({
  message,
  type = 'info',
  onClear,
}: {
  message: string;
  type?: ToastType;
  onClear: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onClear, 3200);
    return () => clearTimeout(timer);
  }, [onClear]);

  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: 24, x: '-50%' }}
      animate={{ opacity: 1, y: 0, x: '-50%' }}
      exit={{ opacity: 0, y: 24, x: '-50%' }}
      transition={{ duration: 0.18 }}
      className={cn(
        'fixed bottom-6 left-1/2 z-[120] px-5 py-2.5 rounded-full text-sm font-medium shadow-2xl flex items-center gap-2.5 border backdrop-blur-xl max-w-[90vw]',
        type === 'error'
          ? 'bg-red-950/95 border-red-500/60 text-red-50'
          : type === 'success'
            ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-50'
            : 'bg-[#141416]/95 border-white/20 text-white'
      )}
    >
      {type === 'error' ? (
        <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
      ) : type === 'success' ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
      ) : (
        <Info className="w-4 h-4 text-brand shrink-0" />
      )}
      <span className="truncate">{message}</span>
    </motion.div>
  );
}
