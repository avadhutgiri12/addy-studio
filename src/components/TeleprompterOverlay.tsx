import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  FlipHorizontal2,
  EyeOff,
  Minus,
  Plus,
} from 'lucide-react';
import { AspectRatioMode, TeleprompterSettings } from '../types/studio';

interface TeleprompterOverlayProps {
  scriptText: string;
  settings: TeleprompterSettings;
  aspectRatio: AspectRatioMode;
  resetToken: number;
  onUpdateSettings: (patch: Partial<TeleprompterSettings>) => void;
}

export const TeleprompterOverlay: React.FC<TeleprompterOverlayProps> = ({
  scriptText,
  settings,
  aspectRatio,
  resetToken,
  onUpdateSettings,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const exactScrollRef = useRef<number>(0);
  const lastTimeRef = useRef<number | null>(null);
  const [isHovering, setIsHovering] = useState(false);
  const [progress, setProgress] = useState(0);

  // Reset scroll position when resetToken increments
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = 0;
    exactScrollRef.current = 0;
    lastTimeRef.current = null;
    setProgress(0);
  }, [resetToken, scriptText]);

  // Smooth requestAnimationFrame auto-scroll
  useEffect(() => {
    if (!settings.enabled || !settings.playing || isHovering) {
      lastTimeRef.current = null;
      return;
    }

    let rafId = 0;

    const tick = (now: number) => {
      const el = scrollContainerRef.current;
      if (!el) return;

      if (lastTimeRef.current === null) {
        lastTimeRef.current = now;
        exactScrollRef.current = el.scrollTop;
      }

      const dt = Math.min(0.1, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;

      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll > 0) {
        const next = exactScrollRef.current + settings.speedPxPerSec * dt;
        if (next >= maxScroll) {
          exactScrollRef.current = maxScroll;
          el.scrollTop = maxScroll;
          setProgress(100);
          onUpdateSettings({ playing: false });
          return;
        }
        exactScrollRef.current = next;
        el.scrollTop = next;
        setProgress(Math.round((next / maxScroll) * 100));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [settings.enabled, settings.playing, settings.speedPxPerSec, isHovering, onUpdateSettings]);

  if (!settings.enabled) return null;

  const handleManualScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    exactScrollRef.current = el.scrollTop;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    setProgress(maxScroll > 0 ? Math.round((el.scrollTop / maxScroll) * 100) : 0);
  };

  const handleReset = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = 0;
    exactScrollRef.current = 0;
    setProgress(0);
  };

  const alignClass =
    settings.verticalAlign === 'top'
      ? 'top-4'
      : settings.verticalAlign === 'center'
      ? 'top-1/2 -translate-y-1/2'
      : 'bottom-20';

  const containerHeightClass =
    aspectRatio === '9:16' ? 'h-[42%] max-h-[340px]' : 'h-[46%] max-h-[300px]';

  const effectiveWidth =
    aspectRatio === '9:16'
      ? Math.max(75, Math.min(96, settings.widthPercent + 14))
      : settings.widthPercent;

  const transformParts: string[] = [];
  if (settings.mirrorX) transformParts.push('scaleX(-1)');
  if (settings.mirrorY) transformParts.push('scaleY(-1)');
  const mirrorTransform = transformParts.length > 0 ? transformParts.join(' ') : undefined;

  const paragraphs = scriptText
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div
      className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 z-20 flex flex-col rounded-2xl border border-white/15 shadow-2xl backdrop-blur-md transition-all duration-200 ${alignClass} ${containerHeightClass}`}
      style={{
        width: `${effectiveWidth}%`,
        backgroundColor: `rgba(9, 9, 11, ${settings.opacity})`,
      }}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
    >
      {/* Top mini control bar */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5 text-[11px] text-zinc-300">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateSettings({ playing: !settings.playing })}
            className={`flex h-6 items-center gap-1 rounded-md px-2 font-medium transition ${
              settings.playing
                ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title="Play / Pause Teleprompter (Space)"
          >
            {settings.playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{settings.playing ? (isHovering ? 'Paused (hover)' : 'Scrolling') : 'Start'}</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="flex h-6 w-6 items-center justify-center rounded-md bg-white/5 text-zinc-300 hover:bg-white/15 hover:text-white"
            title="Reset to top"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <div className="ml-1 flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 font-mono-nums text-[10px]">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ speedPxPerSec: Math.max(15, settings.speedPxPerSec - 8) })
              }
              className="hover:text-white"
              title="Slower ([)"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="min-w-[42px] text-center">{settings.speedPxPerSec}px/s</span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ speedPxPerSec: Math.min(160, settings.speedPxPerSec + 8) })
              }
              className="hover:text-white"
              title="Faster (])"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden font-mono-nums text-[10px] text-zinc-400 sm:inline">
            {progress}%
          </span>
          <button
            type="button"
            onClick={() => onUpdateSettings({ mirrorX: !settings.mirrorX })}
            className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
              settings.mirrorX
                ? 'bg-sky-500/30 text-sky-200'
                : 'bg-white/5 text-zinc-400 hover:bg-white/15 hover:text-white'
            }`}
            title="Mirror horizontally (beam-splitter rig)"
          >
            <FlipHorizontal2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ enabled: false, playing: false })}
            className="flex h-6 w-6 items-center justify-center rounded-md bg-white/5 text-zinc-400 hover:bg-white/15 hover:text-white"
            title="Hide teleprompter (T)"
          >
            <EyeOff className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Scrollable script body with optional reading guide */}
      <div className="relative flex-1 overflow-hidden">
        {settings.showGuideBar && (
          <div className="pointer-events-none absolute inset-x-0 top-[28%] z-10 flex items-center">
            <div className="h-0.5 w-2 rounded-r bg-rose-400/90" />
            <div className="h-11 flex-1 border-y border-rose-400/25 bg-rose-400/10" />
            <div className="h-0.5 w-2 rounded-l bg-rose-400/90" />
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={handleManualScroll}
          className="prompter-mask h-full overflow-y-auto px-5 sm:px-7"
          style={{
            transform: mirrorTransform,
          }}
        >
          {/* Top spacer so first line starts right inside the guide bar */}
          <div className="h-[26%]" />
          {paragraphs.length > 0 ? (
            <div
              className="space-y-5 font-semibold leading-[1.45] tracking-[-0.01em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
              style={{
                fontSize: `${settings.fontSizePx}px`,
              }}
            >
              {paragraphs.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          ) : (
            <p className="text-center text-sm font-normal text-zinc-400">
              Write or paste your script in the Script panel to start prompting.
            </p>
          )}
          {/* Bottom spacer so final line can scroll up to reading eye-line */}
          <div className="h-[68%]" />
        </div>
      </div>
    </div>
  );
};
