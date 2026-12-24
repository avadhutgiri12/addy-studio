import { RecordedClip } from '../types/studio';

export interface SaveClipResult {
  ok: boolean;
  message: string;
  location?: string;
}

function sanitizeFilename(clip: RecordedClip): string {
  const safeTitle = clip.title.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() || 'addy-take';
  const ts = new Date().toISOString().slice(11, 19).replace(/:/g, '');
  return `${safeTitle}-${ts}.${clip.extension}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('Encoded video data was empty'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read video file'));
    reader.readAsDataURL(blob);
  });
}

type NativeWindow = Window & {
  AddyNative?: {
    saveVideo?: (base64Data: string, filename: string, mimeType: string) => string;
  };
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
 * Save a recorded video clip directly into Android Gallery (Movies/AddyStudio)
 * via our native MediaStore bridge on APK builds, with clean fallbacks for web.
 */
export async function saveRecordedClip(clip: RecordedClip): Promise<SaveClipResult> {
  const filename = sanitizeFilename(clip);
  const win = window as NativeWindow;
  const isNative = Boolean(win.Capacitor?.isNativePlatform?.() || win.AddyNative?.saveVideo);

  // 1. Primary Android APK path: Direct MediaStore Gallery save (Movies/AddyStudio)
  if (win.AddyNative?.saveVideo) {
    try {
      const base64 = await blobToBase64(clip.blob);
      const raw = win.AddyNative.saveVideo(
        base64,
        filename,
        clip.mimeType || 'video/mp4'
      );
      const parsed = JSON.parse(raw) as { ok?: boolean; path?: string; error?: string };
      if (parsed.ok) {
        return {
          ok: true,
          location: parsed.path || `Movies/AddyStudio/${filename}`,
          message: `Saved to Gallery: ${parsed.path || `Movies/AddyStudio/${filename}`}`,
        };
      }
      return {
        ok: false,
        message: parsed.error || 'Could not save video to Gallery.',
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Native Gallery save failed.',
      };
    }
  }

  // 2. Backup Capacitor Filesystem + Share sheet (if native bridge missing)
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

      if (win.Capacitor.Plugins.Share && result?.uri) {
        await win.Capacitor.Plugins.Share.share({
          title: clip.title,
          text: `Recorded with Addy Studio (${clip.width}×${clip.height})`,
          url: result.uri,
          dialogTitle: 'Save video to Gallery',
        }).catch(() => {});
      }

      return {
        ok: true,
        location: `Documents/${savedPath}`,
        message: `Saved to Documents/${savedPath}`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Filesystem save failed.',
      };
    }
  }

  // 3. Standard browser download link (Desktop / Mobile Web)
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
