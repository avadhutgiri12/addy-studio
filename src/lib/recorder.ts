export interface CodecChoice {
  mimeType: string;
  extension: string;
  label: string;
}

const PREFERRED_CODECS: CodecChoice[] = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', label: 'MP4 (H.264)' },
  { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4', label: 'MP4 (H.264)' },
  { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM (VP9)' },
  { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8)' },
  { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
];

export function selectBestCodec(): CodecChoice {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', extension: 'webm', label: 'WebM' };
  }
  for (const choice of PREFERRED_CODECS) {
    if (MediaRecorder.isTypeSupported(choice.mimeType)) {
      return choice;
    }
  }
  return { mimeType: '', extension: 'webm', label: 'WebM' };
}

/**
 * Draw video frame onto the target canvas with center-crop (object-fit: cover),
 * smooth high-quality scaling, optional digital zoom, horizontal mirroring
 * (only when enabled — disabled automatically for back cameras), CSS color filter,
 * and optional radial vignette.
 */
export function drawVideoFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  targetW: number,
  targetH: number,
  options: {
    mirror: boolean;
    filter: string;
    vignette: number;
    digitalZoom: number;
  }
): void {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;

  const videoAspect = vw / vh;
  const targetAspect = targetW / targetH;

  let baseSw = vw;
  let baseSh = vh;

  if (videoAspect > targetAspect) {
    // Source is wider than target — crop left/right
    baseSw = vh * targetAspect;
  } else {
    // Source is taller than target — crop top/bottom
    baseSh = vw / targetAspect;
  }

  // Apply digital zoom inside the base crop box
  const zoom = Math.max(1, Math.min(6, options.digitalZoom || 1));
  const sw = baseSw / zoom;
  const sh = baseSh / zoom;
  const sx = (vw - sw) / 2;
  const sy = (vh - sh) / 2;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = options.filter && options.filter !== 'brightness(1.00) contrast(1.00) saturate(1.00)'
    ? options.filter
    : 'none';

  if (options.mirror) {
    ctx.translate(targetW, 0);
    ctx.scale(-1, 1);
  }

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
  ctx.restore();

  if (options.vignette > 0.01) {
    const grad = ctx.createRadialGradient(
      targetW / 2,
      targetH / 2,
      Math.min(targetW, targetH) * 0.28,
      targetW / 2,
      targetH / 2,
      Math.max(targetW, targetH) * 0.72
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${options.vignette.toFixed(2)})`);
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.restore();
  }
}

/**
 * Animated studio fallback pattern when no physical camera is attached.
 */
export function drawDemoFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  targetW: number,
  targetH: number,
  timeSec: number,
  options: {
    filter: string;
    vignette: number;
    label: string;
    digitalZoom: number;
  }
): void {
  ctx.save();
  ctx.filter = options.filter || 'none';

  const zoom = Math.max(1, Math.min(4, options.digitalZoom || 1));
  if (zoom > 1.001) {
    ctx.translate(targetW / 2, targetH / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-targetW / 2, -targetH / 2);
  }

  const cx = targetW * (0.5 + 0.14 * Math.sin(timeSec * 0.45));
  const cy = targetH * (0.45 + 0.1 * Math.cos(timeSec * 0.35));
  const grad = ctx.createRadialGradient(cx, cy, 40, targetW / 2, targetH / 2, Math.max(targetW, targetH) * 0.8);
  grad.addColorStop(0, '#312e81');
  grad.addColorStop(0.45, '#18181b');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, targetW, targetH);

  const orbX = targetW * (0.72 + 0.08 * Math.cos(timeSec * 0.6));
  const orbY = targetH * (0.28 + 0.08 * Math.sin(timeSec * 0.5));
  const orb = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, Math.min(targetW, targetH) * 0.35);
  orb.addColorStop(0, 'rgba(244, 63, 94, 0.24)');
  orb.addColorStop(1, 'rgba(244, 63, 94, 0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, targetW, targetH);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 2;
  const step = 120;
  for (let x = 0; x <= targetW; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, targetH);
    ctx.stroke();
  }
  for (let y = 0; y <= targetH; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(targetW, y);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.font = '600 28px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DEMO STUDIO FEED', targetW / 2, targetH - 110);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.font = '500 22px JetBrains Mono, monospace';
  ctx.fillText(`${options.label}  •  ${zoom.toFixed(1)}×`, targetW / 2, targetH - 72);

  ctx.restore();

  if (options.vignette > 0.01) {
    const vGrad = ctx.createRadialGradient(
      targetW / 2,
      targetH / 2,
      Math.min(targetW, targetH) * 0.28,
      targetW / 2,
      targetH / 2,
      Math.max(targetW, targetH) * 0.72
    );
    vGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vGrad.addColorStop(1, `rgba(0,0,0,${options.vignette.toFixed(2)})`);
    ctx.save();
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.restore();
  }
}
