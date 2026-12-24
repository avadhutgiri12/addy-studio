import React, { useEffect, useRef } from 'react';
import { Download, Trash2, X } from 'lucide-react';
import { RecordedClip } from '../types/studio';
import { formatBytes, formatDuration } from '../lib/scripts';

interface ClipPreviewModalProps {
  clip: RecordedClip | null;
  onClose: () => void;
  onRename: (id: string, title: string) => void;
  onDownload: (clip: RecordedClip) => void;
  onDelete: (id: string) => void;
}

export const ClipPreviewModal: React.FC<ClipPreviewModalProps> = ({
  clip,
  onClose,
  onRename,
  onDownload,
  onDelete,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!clip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    // Explicitly unmute and set full volume so Android WebView plays recorded voice cleanly
    const el = videoRef.current;
    if (el) {
      el.muted = false;
      el.volume = 1;
      el.play().catch(() => {});
    }

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clip, onClose]);

  if (!clip) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
          <input
            type="text"
            value={clip.title}
            onChange={(e) => onRename(clip.id, e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-zinc-100 outline-none focus:border-zinc-700 focus:bg-zinc-900"
          />
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-hidden bg-black p-3">
          <video
            ref={videoRef}
            src={clip.url}
            controls
            playsInline
            muted={false}
            onPlay={() => {
              const el = videoRef.current;
              if (el) {
                el.muted = false;
                el.volume = 1;
              }
            }}
            className="max-h-[64vh] w-full rounded-lg object-contain"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-mono-nums font-medium text-zinc-200">
              {clip.aspectRatio}
            </span>
            <span className="font-mono-nums">
              {clip.width} × {clip.height} @ {clip.fps}fps
            </span>
            <span>•</span>
            <span className="font-mono-nums">{formatDuration(clip.durationSec)}</span>
            <span>•</span>
            <span className="font-mono-nums">{formatBytes(clip.sizeBytes)}</span>
            <span>•</span>
            <span className="uppercase">{clip.extension}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onDelete(clip.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-rose-500/40 hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={() => onDownload(clip)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-400"
            >
              <Download className="h-3.5 w-3.5" />
              Download .{clip.extension}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
