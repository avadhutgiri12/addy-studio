import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const styles =
    toast.type === 'success'
      ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
      : toast.type === 'error'
      ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
      : 'border-[#69D8D4]/40 bg-[#0D0E10]/95 text-zinc-100';

  const Icon =
    toast.type === 'success'
      ? CheckCircle2
      : toast.type === 'error'
      ? AlertCircle
      : Info;

  const iconColor =
    toast.type === 'success'
      ? 'text-emerald-400'
      : toast.type === 'error'
      ? 'text-rose-400'
      : 'text-[#69D8D4]';

  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 z-[80] flex justify-center px-3 sm:top-16">
      <div
        className={`pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-2xl border px-3.5 py-3 shadow-2xl backdrop-blur-xl animate-toast-in ${styles}`}
      >
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold leading-snug text-white">{toast.title}</p>
          {toast.description && (
            <p className="mt-0.5 break-words text-[11px] leading-relaxed opacity-85">
              {toast.description}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-zinc-300 transition active:scale-90 hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
