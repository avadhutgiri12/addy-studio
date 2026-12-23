import React from 'react';
import { Download, Film, Play, Trash2 } from 'lucide-react';
import { RecordedClip } from '../types/studio';
import { formatBytes, formatDuration } from '../lib/scripts';

interface ClipsPanelProps {
  clips: RecordedClip[];
  onPreviewClip: (clip: RecordedClip) => void;
  onDownloadClip: (clip: RecordedClip) => void;
  onDeleteClip: (id: string) => void;
}

export const ClipsPanel: React.FC<ClipsPanelProps> = ({
  clips,
  onPreviewClip,
  onDownloadClip,
  onDeleteClip,
}) => {
  if (clips.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-500">
          <Film className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium text-zinc-200">No takes yet</p>
          <p className="text-xs leading-relaxed text-zinc-500">
            Hit the record button or press <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono-nums text-[10px] text-zinc-300">R</kbd> to record 1080p 30fps video in 16:9 or 9:16.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Recorded Takes ({clips.length})
        </h3>
      </div>

      <div className="space-y-2.5">
        {clips.map((clip) => (
          <div
            key={clip.id}
            className="group overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 transition hover:border-zinc-700"
          >
            <button
              type="button"
              onClick={() => onPreviewClip(clip)}
              className="relative flex w-full items-center justify-center bg-black"
            >
              <video
                src={clip.url}
                className={`max-h-36 w-full object-contain ${
                  clip.aspectRatio === '9:16' ? 'bg-zinc-950' : ''
                }`}
                muted
                preload="metadata"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-zinc-950 shadow-lg">
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </span>
              </span>
              <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono-nums text-[10px] font-semibold text-white backdrop-blur-sm">
                {clip.aspectRatio}
              </span>
              <span className="absolute bottom-2 right-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono-nums text-[10px] text-zinc-200 backdrop-blur-sm">
                {formatDuration(clip.durationSec)}
              </span>
            </button>

            <div className="space-y-2 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-zinc-100">{clip.title}</p>
                  <p className="font-mono-nums text-[10px] text-zinc-400">
                    {clip.width}×{clip.height} • {clip.fps}fps • {formatBytes(clip.sizeBytes)}
                  </p>
                </div>
                <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-zinc-300">
                  {clip.extension}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDownloadClip(clip)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-zinc-800 py-1.5 text-[11px] font-medium text-zinc-100 transition hover:bg-rose-500 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteClip(clip.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 transition hover:border-rose-500/40 hover:text-rose-400"
                  title="Delete clip"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
