import { RecordedClip } from '../types/studio';

export interface SaveClipResult {
  ok: boolean;
  message: string;
  location?: string;
}

const CHUNK_BYTE_SIZE = 192 * 1024; // Multiple of 3 bytes (196,608) for clean base64 encoding

function sanitizeFilename(clip: RecordedClip): string {
  const safeTitle = clip.title.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() || 'addy-take';
  const ts = new Date().toISOString().slice(11, 19).replace(/:/g, '');
  return `${safeTitle}-${ts}.${clip.extension}`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const sub = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

type NativeWindow = Window & {
  AddyNative?: {
    beginSave?: (filename: string, mimeType: string) => string;
    appendChunk?: (chunkBase64: string) => string;
    finishSave?: () => string;
    cancelSave?: () => void;
    requestAppPermissions?: () => void;
  };
  Capacitor?: {
    isNativePlatform?: () => boolean;
  };
};

/**
 * Stream a recorded video clip directly into Android Gallery (Movies/AddyStudio)
 * in small clean Base64 chunks — completely eliminates `bad base-64` errors on large clips.
 */
export async function saveRecordedClip(
  clip: RecordedClip,
  onProgress?: (percent: number) => void
): Promise<SaveClipResult> {
  const filename = sanitizeFilename(clip);
  const win = window as NativeWindow;

  // 1. Primary Android APK path: Chunked native MediaStore bridge
  if (
    win.AddyNative?.beginSave &&
    win.AddyNative?.appendChunk &&
    win.AddyNative?.finishSave
  ) {
    try {
      const startRaw = win.AddyNative.beginSave(filename, clip.mimeType || 'video/mp4');
      const startRes = JSON.parse(startRaw) as { ok?: boolean; error?: string };
      if (!startRes.ok) {
        return {
          ok: false,
          message: startRes.error || 'Could not start Gallery save.',
        };
      }

      const buffer = await clip.blob.arrayBuffer();
      const totalBytes = buffer.byteLength;
      if (totalBytes === 0) {
        win.AddyNative.cancelSave?.();
        return { ok: false, message: 'Recorded video file is empty.' };
      }

      let offset = 0;
      while (offset < totalBytes) {
        const end = Math.min(offset + CHUNK_BYTE_SIZE, totalBytes);
        const slice = new Uint8Array(buffer, offset, end - offset);
        const chunkBase64 = uint8ToBase64(slice);

        const appendRaw = win.AddyNative.appendChunk(chunkBase64);
        const appendRes = JSON.parse(appendRaw) as { ok?: boolean; error?: string };
        if (!appendRes.ok) {
          win.AddyNative.cancelSave?.();
          return {
            ok: false,
            message: appendRes.error || 'Failed writing video chunk.',
          };
        }

        offset = end;
        onProgress?.(Math.min(99, Math.round((offset / totalBytes) * 100)));
      }

      const finishRaw = win.AddyNative.finishSave();
      const finishRes = JSON.parse(finishRaw) as {
        ok?: boolean;
        path?: string;
        error?: string;
      };
      if (!finishRes.ok) {
        return {
          ok: false,
          message: finishRes.error || 'Could not finalize video in Gallery.',
        };
      }

      onProgress?.(100);
      return {
        ok: true,
        location: finishRes.path || `Movies/AddyStudio/${filename}`,
        message: `Saved to Gallery: ${finishRes.path || `Movies/AddyStudio/${filename}`}`,
      };
    } catch (err) {
      win.AddyNative.cancelSave?.();
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Native Gallery save failed.',
      };
    }
  }

  // 2. Standard browser download link (Desktop / Mobile Web)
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
