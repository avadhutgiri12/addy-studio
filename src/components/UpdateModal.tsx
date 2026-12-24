import React from 'react';
import { Download, Sparkles, X, ExternalLink } from 'lucide-react';
import { UpdateInfo } from '../lib/version';

interface UpdateModalProps {
  update: UpdateInfo | null;
  onDismiss: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({ update, onDismiss }) => {
  if (!update) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-[#121315] shadow-2xl animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top accent banner */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800/80 bg-gradient-to-br from-[#69D8D4]/15 via-transparent to-rose-500/10 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#69D8D4]/20 text-[#69D8D4] ring-1 ring-[#69D8D4]/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Update Available!</h2>
              <p className="font-mono-nums text-xs text-zinc-300">
                v{update.currentVersion} →{' '}
                <span className="font-semibold text-[#69D8D4]">v{update.latestVersion}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/8 text-zinc-400 transition active:scale-90 hover:bg-white/15 hover:text-white"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Release Notes */}
        <div className="max-h-56 overflow-y-auto px-5 py-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            What&apos;s New in {update.releaseName}
          </p>
          <div className="whitespace-pre-line text-xs leading-relaxed text-zinc-200">
            {update.releaseNotes}
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-col gap-2 border-t border-zinc-800/80 p-4 sm:flex-row">
          <button
            type="button"
            onClick={onDismiss}
            className="flex-1 rounded-2xl border border-zinc-700 bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-300 transition active:scale-95 hover:bg-zinc-800 hover:text-white"
          >
            Later
          </button>
          <a
            href={update.downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-[1.6] items-center justify-center gap-2 rounded-2xl bg-[#EF4444] py-2.5 text-xs font-semibold text-white shadow-lg shadow-red-500/25 transition active:scale-95 hover:bg-red-500"
          >
            <Download className="h-4 w-4" />
            Download Update
            <ExternalLink className="h-3 w-3 opacity-80" />
          </a>
        </div>
      </div>
    </div>
  );
};
