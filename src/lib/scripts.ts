import { ScriptItem } from '../types/studio';

const STORAGE_KEY = 'addy-studio-scripts-v1';

export const DEFAULT_SCRIPTS: ScriptItem[] = [
  {
    id: 'welcome-landscape',
    title: 'Product Intro (16:9)',
    content: `Hey everyone, welcome back to the studio!

Today we're testing Addy Studio — a clean, browser-based camera and teleprompter built for creators who shoot both widescreen 16:9 and vertical 9:16 video at full 1080p, 30 frames per second.

Notice how the script sits right next to your camera lens so your eye line stays natural the entire time.

You can adjust the scroll speed, font size, opacity, and even mirror the text for a glass teleprompter rig.

When you hit record, the countdown ticks down, the teleprompter starts scrolling automatically, and your finished clip stays crisp and clean with zero overlay text burned in.

Let's dive right in!`,
    updatedAt: Date.now(),
  },
  {
    id: 'reel-hook-vertical',
    title: 'Quick Hook (9:16)',
    content: `Stop looking away from your camera when you record talking-head reels.

Switch to 9:16 mode, drop your script into the teleprompter, and align the reading guide bar right below your lens.

You still get full 1080 by 1920 at 30 frames per second — plus live color filters baked straight into the take.

Save your script, hit R to record, and download your clip the second you finish.`,
    updatedAt: Date.now() - 1000 * 60 * 5,
  },
];

export function loadScripts(): ScriptItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SCRIPTS;
    const parsed = JSON.parse(raw) as ScriptItem[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_SCRIPTS;
    return parsed;
  } catch {
    return DEFAULT_SCRIPTS;
  }
}

export function saveScripts(scripts: ScriptItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(scripts));
  } catch {
    // Ignore storage quota errors
  }
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateReadTimeSec(wordCount: number, speedPxPerSec: number, fontSizePx: number): number {
  if (wordCount === 0) return 0;
  // Approximate WPM proportional to scroll speed and inversely proportional to font size
  const approxWpm = Math.max(60, Math.min(280, Math.round((speedPxPerSec * 125) / fontSizePx)));
  return Math.max(1, Math.round((wordCount / approxWpm) * 60));
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}
