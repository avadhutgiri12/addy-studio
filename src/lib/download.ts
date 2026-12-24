import { RecordedClip } from '../types/studio';

export interface SaveClipResult {
  ok: boolean;
  message: string;
  location?: string;
}

function sanitizeFilename(clip: RecordedClip): string {
  const safeTitle = clip.title.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() || 'addy-take';
  return `${safeTitle}-${clip.width}x${clip.height}-${clip.fps}fps.${clip.extension}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read video file'));
    reader.readAsDataURL(blob);
  });
}

type CapacitorWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      Filesystem?: {
        writeFile: (opts: {
          path: string;
          data: string;
          directory: string;
          recursive?: boolean;
        }) => Promise<{ uri?: string }>;
      };
      Share?: {
        share: (opts: {
          title?: string;
          text?: string;
          url?: string;
          dialogTitle?: string;
        }) => Promise<void>;
      };
    };
  };
};

/**
 * Save a recorded video clip reliably on both Android APK (Capacitor WebView)
 * and standard desktop/mobile web browsers.
 */
export async function saveRecordedClip(clip: RecordedClip): Promise<SaveClipResult> {
  const filename = sanitizeFilename(clip);
  const win = window as CapacitorWindow;
  const isNative = Boolean(win.Capacitor?.isNativePlatform?.());

  // 1. Native Android APK path via Capacitor Filesystem (+ Share sheet if available)
  if (isNative && win.Capacitor?.Plugins?.Filesystem) {
    try {
      const base64 = await blobToBase64(clip.blob);
      const savedPath = `AddyStudio/${filename}`;
      const result = await win.Capacitor.Plugins.Filesystem.writeFile({
        path: savedPath,
        data: base64,
        directory: 'DOCUMENTS',
        recursive: true,
      });

      // Optionally offer Share sheet so user can also send directly to Gallery / Photos
      if (win.Capacitor.Plugins.Share && result?.uri) {
        try {
          await win.Capacitor.Plugins.Share.share({
            title: clip.title,
            text: `Recorded with Addy Studio (${clip.width}×${clip.height})`,
            url: result.uri,
            dialogTitle: 'Save or share your video',
          });
        } catch {
          // User canceled share dialog — file is still saved in Documents/AddyStudio!
        }
      }

      return {
        ok: true,
        location: `Documents/${savedPath}`,
        message: `Saved ${filename} to Documents/AddyStudio`,
      };
    } catch (err) {
      // Fall back to browser download if Filesystem fails
      console.warn('Capacitor Filesystem save failed, trying fallback:', err);
    }
  }

  // 2. Web Share API (works great on modern Android Chrome / Safari with files!)
  if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
    try {
      const file = new File([clip.blob], filename, { type: clip.mimeType || 'video/mp4' });
      if (navigator.canShare({ files: [file] }) && isNative) {
        await navigator.share({
          title: clip.title,
          files: [file],
        });
        return {
          ok: true,
          location: 'Shared / Saved',
          message: `Exported ${filename}`,
        };
      }
    } catch {
      // Ignore cancel or unsupported share
    }
  }

  // 3. Standard browser download link
  try {
    const url = clip.url || URL.createObjectURL(clip.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
    }, 300);

    return {
      ok: true,
      location: 'Downloads',
      message: `Downloaded ${filename}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Download failed. Please try again.',
    };
  }
}
