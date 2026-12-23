import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  EyeOff,
  Minus,
  Plus,
} from 'lucide-react';
import { PrompterRotationMode, TeleprompterSettings } from '../types/studio';

interface TeleprompterOverlayProps {
  scriptText: string;
  settings: TeleprompterSettings;
  detectedAngle: 0 | 90 | -90 | 180;
  resetToken: number;
  onUpdateSettings: (patch: Partial<TeleprompterSettings>) => void;
}

const ROTATION_CYCLE: PrompterRotationMode[] = ['auto', 0, 90, -90, 180];

export const TeleprompterOverlay: React.FC<TeleprompterOverlayProps> = ({
  scriptText,
  settings,
  detectedAngle,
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

  const cycleRotation = () => {
    const currentIdx = ROTATION_CYCLE.indexOf(settings.rotationMode);
    const next = ROTATION_CYCLE[(currentIdx + 1) % ROTATION_CYCLE.length];
    onUpdateSettings({
      rotationMode: next,
      autoRotate: next === 'auto',
    });
  };

  // Resolve effective rotation angle in degrees
  const activeAngle: 0 | 90 | -90 | 180 =
    settings.rotationMode === 'auto' ? detectedAngle : settings.rotationMode;
  const isSideways = activeAngle === 90 || activeAngle === -90;

  // Center when rotated sideways so the teleprompter fits cleanly without clipping off-screen
  const positionStyle: React.CSSProperties = isSideways
    ? {
        top: '50%',
        left: '50%',
        width: 'min(74vh, 440px)',
        height: 'min(76vw, 280px)',
        transform: `translate(-50%, -50%) rotate(${activeAngle}deg)`,
        backgroundColor: `rgba(9, 9, 11, ${settings.opacity})`,
      }
    : {
        left: '50%',
        top:
          settings.verticalAlign === 'top'
            ? '12px'
            : settings.verticalAlign === 'center'
            ? '50%'
            : undefined,
        bottom: settings.verticalAlign === 'bottom' ? '12px' : undefined,
        width: `${Math.max(82, Math.min(96, settings.widthPercent + 16))}%`,
        height: '38%',
        maxHeight: '300px',
        minHeight: '148px',
        transform:
          settings.verticalAlign === 'center'
            ? `translate(-50%, -50%) rotate(${activeAngle}deg)`
            : `translateX(-50%) rotate(${activeAngle}deg)`,
        backgroundColor: `rgba(9, 9, 11, ${settings.opacity})`,
      };

  const mirrorParts: string[] = [];
  if (settings.mirrorX) mirrorParts.push('scaleX(-1)');
  if (settings.mirrorY) mirrorParts.push('scaleY(-1)');
  const mirrorTransform = mirrorParts.length > 0 ? mirrorParts.join(' ') : undefined;

  const paragraphs = scriptText
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const rotationLabel =
    settings.rotationMode === 'auto'
      ? `Auto ${activeAngle}°`
      : `${settings.rotationMode}°`;

  return (
    <div
      className="pointer-events-auto absolute z-20 flex flex-col rounded-2xl border border-white/15 shadow-2xl backdrop-blur-xl transition-all duration-300"
      style={positionStyle}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onTouchStart={() => setIsHovering(true)}
      onTouchEnd={() => setIsHovering(false)}
    >
      {/* Top slim control bar */}
      <div className="flex items-center justify-between gap-1 border-b border-white/10 px-2.5 py-1.5 text-[11px] text-zinc-200">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdateSettings({ playing: !settings.playing })}
            className={`flex h-6 items-center gap-1 rounded-full px-2.5 font-medium transition ${
              settings.playing
                ? 'bg-rose-500/30 text-rose-100 hover:bg-rose-500/40'
                : 'bg-white/12 text-white hover:bg-white/20'
            }`}
            title="Play / Pause Teleprompter (Space)"
          >
            {settings.playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{settings.playing ? (isHovering ? 'Hold' : 'Live') : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/8 text-zinc-300 hover:bg-white/18 hover:text-white"
            title="Reset to top"
          >
            <RotateCcw className="h-3 w-3" />
          </button>

          <div className="flex items-center gap-0.5 rounded-full bg-white/8 px-1 py-0.5 font-mono-nums text-[10px]">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ speedPxPerSec: Math.max(15, settings.speedPxPerSec - 8) })
              }
              className="rounded-full p-0.5 hover:bg-white/10 hover:text-white"
              title="Slower ([)"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="min-w-[28px] text-center">{settings.speedPxPerSec}</span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ speedPxPerSec: Math.min(160, settings.speedPxPerSec + 8) })
              }
              className="rounded-full p-0.5 hover:bg-white/10 hover:text-white"
              title="Faster (])"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* Manual / Auto Rotate Teleprompter Orientation Button */}
          <button
            type="button"
            onClick={cycleRotation}
            className={`inline-flex h-6 items-center gap-1 rounded-full px-2 font-mono-nums text-[10px] font-medium transition ${
              settings.rotationMode === 'auto'
                ? 'bg-[#69D8D4]/20 text-[#69D8D4]'
                : 'bg-amber-400/20 text-amber-200'
            }`}
            title="Rotate teleprompter orientation (Auto / 0° / 90° / -90° / 180°)"
          >
            <RotateCw className="h-3 w-3" />
            <span>{rotationLabel}</span>
          </button>

          <span className="hidden font-mono-nums text-[10px] text-zinc-400 sm:inline">
            {progress}%
          </span>

          <button
            type="button"
            onClick={() => onUpdateSettings({ mirrorX: !settings.mirrorX })}
            className={`flex h-6 w-6 items-center justify-center rounded-full transition ${
              settings.mirrorX
                ? 'bg-sky-500/30 text-sky-200'
                : 'bg-white/8 text-zinc-400 hover:bg-white/18 hover:text-white'
            }`}
            title="Mirror text horizontally"
          >
            <FlipHorizontal2 className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ enabled: false, playing: false })}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/8 text-zinc-400 hover:bg-white/18 hover:text-white"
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
            <div className="h-0.5 w-2.5 rounded-r bg-rose-400" />
            <div className="h-10 flex-1 border-y border-rose-400/25 bg-rose-500/10" />
            <div className="h-0.5 w-2.5 rounded-l bg-rose-400" />
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={handleManualScroll}
          className="prompter-mask h-full overflow-y-auto px-4 sm:px-6"
          style={{
            transform: mirrorTransform,
          }}
        >
          <div className="h-[24%]" />
          {paragraphs.length > 0 ? (
            <div
              className="space-y-4 font-semibold leading-[1.42] tracking-[-0.01em] text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
              style={{
                fontSize: `${Math.max(18, Math.min(44, Math.round(settings.fontSizePx * 0.9)))}px`,
              }}
            >
              {paragraphs.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          ) : (
            <p className="text-center text-sm font-normal text-zinc-400">
              Tap Script below to paste or write your talking points.
            </p>
          )}
          <div className="h-[68%]" />
        </div>
      </div>
    </div>
  );
};
