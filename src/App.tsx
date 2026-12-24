import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Film,
  FlipHorizontal2,
  Grid3X3,
  Lock,
  Mic,
  MicOff,
  Minus,
  Monitor,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  RotateCw,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  Square,
  SwitchCamera,
  Timer,
  X,
} from 'lucide-react';
import {
  AspectRatioMode,
  CameraFacing,
  ColorAdjustments,
  FilterPresetId,
  GridOverlayMode,
  InspectorTab,
  PrompterRotationMode,
  RECORDING_PROFILES,
  RecordedClip,
  RecordingState,
  ScriptItem,
  TeleprompterSettings,
} from './types/studio';
import { buildCanvasFilter, DEFAULT_ADJUSTMENTS, FILTER_PRESETS } from './lib/filters';
import {
  drawDemoFrameToCanvas,
  drawVideoFrameToCanvas,
  selectBestCodec,
} from './lib/recorder';
import { formatDuration, loadScripts, saveScripts } from './lib/scripts';
import { TeleprompterOverlay } from './components/TeleprompterOverlay';
import { GridOverlay } from './components/GridOverlay';
import { ScriptPanel } from './components/ScriptPanel';
import { FiltersPanel } from './components/FiltersPanel';
import { ClipsPanel } from './components/ClipsPanel';
import { ClipPreviewModal } from './components/ClipPreviewModal';
import { Toast, ToastMessage } from './components/Toast';
import { UpdateModal } from './components/UpdateModal';
import { saveRecordedClip } from './lib/download';
import { APP_VERSION, checkForAppUpdate, UpdateInfo } from './lib/version';

const INITIAL_PROMPTER: TeleprompterSettings = {
  enabled: true,
  playing: false,
  speedPxPerSec: 42,
  fontSizePx: 26,
  opacity: 0.58,
  widthPercent: 72,
  verticalAlign: 'top',
  mirrorX: false,
  mirrorY: false,
  showGuideBar: true,
  autoStartOnRecord: true,
  autoResetOnRecord: true,
  autoRotate: true,
  rotationMode: 'auto',
};

const ROTATION_MODES: PrompterRotationMode[] = ['auto', 0, 90, -90, 180];

function detectScreenAngle(): 0 | 90 | -90 | 180 {
  if (typeof window === 'undefined') return 0;
  const rawAngle = window.screen?.orientation?.angle;
  if (typeof rawAngle === 'number') {
    if (rawAngle === 90) return -90;
    if (rawAngle === 270 || rawAngle === -90) return 90;
    if (rawAngle === 180) return 180;
    return 0;
  }
  return window.innerWidth > window.innerHeight ? 90 : 0;
}

function isNeutralAdjustments(a: ColorAdjustments): boolean {
  return (
    Math.abs(a.brightness - 1) < 0.01 &&
    Math.abs(a.contrast - 1) < 0.01 &&
    Math.abs(a.saturation - 1) < 0.01 &&
    a.vignette < 0.01
  );
}

interface ZoomCapabilities {
  supported: boolean;
  min: number;
  max: number;
  step: number;
}

export function App() {
  // Core studio mode (vertical 9:16 locked; teleprompter rotates freely to any angle)
  const [detectedAngle, setDetectedAngle] = useState<0 | 90 | -90 | 180>(() =>
    detectScreenAngle()
  );
  const aspectRatio: AspectRatioMode = '9:16';
  const [gridMode, setGridMode] = useState<GridOverlayMode>('off');
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>('user');
  const [mirrorCamera, setMirrorCamera] = useState(true); // true ONLY for front camera by default
  const [countdownSetting, setCountdownSetting] = useState<0 | 3 | 5>(3);
  const [micMuted, setMicMuted] = useState(false);
  const [useDemoFeed, setUseDemoFeed] = useState(false);

  // Zoom state (hardware optical/sensor zoom when available, smooth digital fallback)
  const [zoom, setZoom] = useState(1);
  const [showZoomSlider, setShowZoomSlider] = useState(false);
  const [hwZoom, setHwZoom] = useState<ZoomCapabilities>({
    supported: false,
    min: 1,
    max: 4,
    step: 0.1,
  });

  // Device state
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [selectedAudioId, setSelectedAudioId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [hasAudioTrack, setHasAudioTrack] = useState(false);
  const [nativeInfo, setNativeInfo] = useState<string>('');
  const [audioLevel, setAudioLevel] = useState(0);

  // Filters
  const [activePreset, setActivePreset] = useState<FilterPresetId>('neutral');
  const [adjustments, setAdjustments] = useState<ColorAdjustments>(DEFAULT_ADJUSTMENTS);

  // Scripts & teleprompter
  const [scripts, setScripts] = useState<ScriptItem[]>(() => loadScripts());
  const [activeScriptId, setActiveScriptId] = useState<string>(() => loadScripts()[0]?.id ?? '');
  const [prompter, setPrompter] = useState<TeleprompterSettings>(INITIAL_PROMPTER);
  const [resetScrollToken, setResetScrollToken] = useState(0);

  // Recording state
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [countdownValue, setCountdownValue] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [clips, setClips] = useState<RecordedClip[]>([]);
  const [previewClip, setPreviewClip] = useState<RecordedClip | null>(null);

  // UI chrome: desktop side inspector open vs mobile slide-up bottom sheet
  const [desktopInspectorOpen, setDesktopInspectorOpen] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('script');

  // Toast popup & GitHub Release auto-update state
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string, durationMs = 4200) => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), type, title, description });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  // Refs for streaming/compositing
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingStartRef = useRef<number>(0);
  const elapsedTimerRef = useRef<number | null>(null);
  const pausedDurationRef = useRef<number>(0);
  const pauseStartedAtRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  const codecInfo = useMemo(() => selectBestCodec(), []);
  const profile = RECORDING_PROFILES[aspectRatio];
  const activeScript = scripts.find((s) => s.id === activeScriptId) ?? scripts[0];

  // If no filters, no mirror, and no extra digital zoom, bypass Canvas and record RAW native stream!
  const digitalZoom = hwZoom.supported ? 1 : Math.max(1, zoom);
  const isDefaultColor = activePreset === 'neutral' && isNeutralAdjustments(adjustments);
  const canUseDirectNative =
    !useDemoFeed &&
    isDefaultColor &&
    !mirrorCamera &&
    digitalZoom <= 1.01 &&
    Boolean(streamRef.current?.getVideoTracks().length);

  // Latest render params stored in ref so animation loop stays lock-free
  const renderParamsRef = useRef({
    aspectRatio,
    mirrorCamera,
    filterString: buildCanvasFilter(activePreset, adjustments),
    vignette: adjustments.vignette,
    useDemoFeed,
    digitalZoom,
  });

  useEffect(() => {
    renderParamsRef.current = {
      aspectRatio,
      mirrorCamera,
      filterString: buildCanvasFilter(activePreset, adjustments),
      vignette: adjustments.vignette,
      useDemoFeed,
      digitalZoom,
    };
  }, [aspectRatio, mirrorCamera, activePreset, adjustments, useDemoFeed, digitalZoom]);

  // Persist scripts
  useEffect(() => {
    saveScripts(scripts);
  }, [scripts]);

  // Check GitHub Releases for a newer version automatically when app opens
  useEffect(() => {
    let active = true;
    checkForAppUpdate().then((info) => {
      if (active && info) {
        setUpdateInfo(info);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Listen to physical mobile phone orientation & tilt changes (works even if screen lock is ON)
  useEffect(() => {
    const handleOrientationChange = () => {
      setDetectedAngle(detectScreenAngle());
    };

    const handleDeviceOrientation = (ev: DeviceOrientationEvent) => {
      const beta = ev.beta;
      const gamma = ev.gamma;
      if (beta === null || gamma === null) return;
      // Only switch when phone is clearly tilted sideways or upside-down
      if (Math.abs(gamma) > 48 && Math.abs(beta) < 42) {
        setDetectedAngle(gamma > 0 ? -90 : 90);
      } else if (beta < -45 && Math.abs(gamma) < 40) {
        setDetectedAngle(180);
      } else if (beta > 35 && Math.abs(gamma) < 40) {
        setDetectedAngle(0);
      }
    };

    const mql = window.matchMedia?.('(orientation: landscape)');
    window.addEventListener('resize', handleOrientationChange);
    window.screen?.orientation?.addEventListener?.('change', handleOrientationChange);
    mql?.addEventListener?.('change', handleOrientationChange);
    window.addEventListener('deviceorientation', handleDeviceOrientation);

    return () => {
      window.removeEventListener('resize', handleOrientationChange);
      window.screen?.orientation?.removeEventListener?.('change', handleOrientationChange);
      mql?.removeEventListener?.('change', handleOrientationChange);
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
    };
  }, []);

  // Enumerate cameras & mics
  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const mics = devices.filter((d) => d.kind === 'audioinput');
      setVideoDevices(cams);
      setAudioDevices(mics);
      if (!selectedAudioId && mics[0]) setSelectedAudioId(mics[0].deviceId);
    } catch {
      // Ignore device listing errors
    }
  }, [selectedAudioId]);

  // Stop active camera stream
  const stopMediaStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      analyserRef.current = null;
    }
    setCameraReady(false);
    setHasAudioTrack(false);
    setAudioLevel(0);
    setNativeInfo('');
    setHwZoom({ supported: false, min: 1, max: 4, step: 0.1 });
  }, []);

  // Start camera & mic with high native original quality constraints
  const startCamera = useCallback(async () => {
    if (useDemoFeed) {
      stopMediaStream();
      setCameraError(null);
      setCameraReady(true);
      setNativeInfo('Demo Feed');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable. Using Demo Studio Feed.');
      setUseDemoFeed(true);
      return;
    }

    stopMediaStream();
    setCameraError(null);

    const videoConstraints: MediaTrackConstraints = {
      width: { ideal: 1920, min: 640 },
      height: { ideal: 1080, min: 480 },
      frameRate: { ideal: 30 },
      ...(selectedVideoId ? { deviceId: { exact: selectedVideoId } } : { facingMode: { ideal: cameraFacing } }),
    };

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(selectedAudioId ? { deviceId: { exact: selectedAudioId } } : {}),
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: audioConstraints,
      });

      streamRef.current = stream;

      const vTrack = stream.getVideoTracks()[0];
      if (vTrack) {
        const settings = vTrack.getSettings();
        if (settings.width && settings.height) {
          const fpsLabel = settings.frameRate ? ` • ${Math.round(settings.frameRate)}fps` : '';
          setNativeInfo(`${settings.width}×${settings.height}${fpsLabel}`);
        }

        // Detect actual facing mode & auto-fix mirroring so back camera is NEVER inverted
        const actualFacing = settings.facingMode;
        const labelLower = (vTrack.label || '').toLowerCase();
        const isBack =
          actualFacing === 'environment' ||
          labelLower.includes('back') ||
          labelLower.includes('rear') ||
          labelLower.includes('environment') ||
          (!actualFacing && cameraFacing === 'environment');

        setMirrorCamera(!isBack);

        // Read hardware zoom capabilities if supported by Android/mobile browser
        try {
          const caps = vTrack.getCapabilities?.() as MediaTrackCapabilities & {
            zoom?: { min: number; max: number; step: number };
            focusMode?: string[];
            exposureMode?: string[];
            whiteBalanceMode?: string[];
          };

          if (caps?.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
            setHwZoom({
              supported: true,
              min: Math.max(0.5, Number(caps.zoom.min.toFixed(2))),
              max: Math.min(8, Number(caps.zoom.max.toFixed(2))),
              step: caps.zoom.step || 0.1,
            });
          } else {
            setHwZoom({ supported: false, min: 1, max: 4, step: 0.1 });
          }

          // Hint continuous focus/exposure/white-balance for cleaner, less grainy video
          const advanced: Record<string, unknown> = {};
          if (caps?.focusMode?.includes('continuous')) advanced.focusMode = 'continuous';
          if (caps?.exposureMode?.includes('continuous')) advanced.exposureMode = 'continuous';
          if (caps?.whiteBalanceMode?.includes('continuous')) advanced.whiteBalanceMode = 'continuous';
          if (Object.keys(advanced).length > 0) {
            await vTrack.applyConstraints({
              advanced: [advanced as MediaTrackConstraintSet],
            }).catch(() => {});
          }
        } catch {
          setHwZoom({ supported: false, min: 1, max: 4, step: 0.1 });
        }
      }

      stream.getAudioTracks().forEach((t) => {
        t.enabled = !micMuted;
      });
      setHasAudioTrack(stream.getAudioTracks().length > 0);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      // Live Web Audio analyser
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioCtx();
        const src = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;
      } catch {
        // Optional meter failure shouldn't block recording
      }

      setCameraReady(true);
      await refreshDevices();
    } catch (err) {
      // Android mic conflict fallback (e.g. Google Assistant momentarily holding mic)
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
        streamRef.current = videoOnly;
        if (videoRef.current) {
          videoRef.current.srcObject = videoOnly;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
        setHasAudioTrack(false);
        showToast(
          'error',
          'Microphone unavailable',
          'Grant Mic permission or close Google Assistant, then tap the Mic button to retry audio.',
          7000
        );
        await refreshDevices();
      } catch {
        const msg =
          err instanceof Error ? err.message : 'Unable to access camera/microphone.';
        setCameraError(msg);
        setCameraReady(false);
        setHasAudioTrack(false);
      }
    }
  }, [cameraFacing, micMuted, refreshDevices, selectedAudioId, selectedVideoId, stopMediaStream, useDemoFeed]);

  // Restart camera when facing / device / demo changes while not recording
  // Also release camera + mic while previewing a recorded clip so Android stops audio-conflict toasts
  useEffect(() => {
    if (recordingState === 'recording' || recordingState === 'paused') return;
    if (previewClip) {
      stopMediaStream();
      return;
    }
    startCamera();
    return () => {
      stopMediaStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraFacing, selectedVideoId, selectedAudioId, useDemoFeed, previewClip]);

  // Apply hardware zoom constraint dynamically when zoom slider/pills change
  useEffect(() => {
    if (!hwZoom.supported || !streamRef.current) return;
    const vTrack = streamRef.current.getVideoTracks()[0];
    if (!vTrack) return;
    const clamped = Math.max(hwZoom.min, Math.min(hwZoom.max, zoom));
    vTrack
      .applyConstraints({
        advanced: [{ zoom: clamped } as unknown as MediaTrackConstraintSet],
      })
      .catch(() => {});
  }, [zoom, hwZoom]);

  // Sync mute state without restarting camera
  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !micMuted;
      });
    }
  }, [micMuted]);

  // Live audio meter loop
  useEffect(() => {
    let rafId = 0;
    const data = new Uint8Array(128);
    const tick = () => {
      const analyser = analyserRef.current;
      if (analyser && !micMuted) {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        setAudioLevel(Math.min(1, avg * 2.2));
      } else {
        setAudioLevel(0);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [micMuted]);

  // High-quality 30fps Canvas compositor loop
  useEffect(() => {
    let rafId = 0;
    const startTs = performance.now();

    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const params = renderParamsRef.current;
        const prof = RECORDING_PROFILES[params.aspectRatio];
        if (canvas.width !== prof.width || canvas.height !== prof.height) {
          canvas.width = prof.width;
          canvas.height = prof.height;
        }
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          const video = videoRef.current;
          if (!params.useDemoFeed && video && video.readyState >= 2) {
            drawVideoFrameToCanvas(ctx, video, prof.width, prof.height, {
              mirror: params.mirrorCamera,
              filter: params.filterString,
              vignette: params.vignette,
              digitalZoom: params.digitalZoom,
            });
          } else {
            drawDemoFrameToCanvas(ctx, prof.width, prof.height, (now - startTs) / 1000, {
              filter: params.filterString,
              vignette: params.vignette,
              label: `${prof.width}×${prof.height} • 30fps`,
              digitalZoom: params.digitalZoom,
            });
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Switch front / back camera cleanly (auto-fixes mirroring!)
  const handleFlipCamera = useCallback(() => {
    if (useDemoFeed) return;
    setSelectedVideoId('');
    setZoom(1);
    setCameraFacing((prev) => {
      const next: CameraFacing = prev === 'user' ? 'environment' : 'user';
      setMirrorCamera(next === 'user');
      return next;
    });
  }, [useDemoFeed]);

  // Zoom helper
  const updateZoom = useCallback(
    (nextZoom: number) => {
      const minZ = hwZoom.supported ? hwZoom.min : 1;
      const maxZ = hwZoom.supported ? hwZoom.max : 4;
      setZoom(Number(Math.max(minZ, Math.min(maxZ, nextZoom)).toFixed(2)));
    },
    [hwZoom]
  );

  // Quick zoom preset pills
  const zoomPresets = useMemo(() => {
    const list: number[] = [];
    if (hwZoom.supported && hwZoom.min <= 0.65) list.push(Number(hwZoom.min.toFixed(1)));
    list.push(1);
    const maxZ = hwZoom.supported ? hwZoom.max : 4;
    if (maxZ >= 1.5) list.push(1.5);
    if (maxZ >= 2) list.push(2);
    if (maxZ >= 3) list.push(3);
    return list;
  }, [hwZoom]);

  const updatePrompter = useCallback((patch: Partial<TeleprompterSettings>) => {
    setPrompter((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleCreateScript = useCallback(() => {
    const id = `script-${Date.now()}`;
    const newScript: ScriptItem = {
      id,
      title: `New Script ${scripts.length + 1}`,
      content: '',
      updatedAt: Date.now(),
    };
    setScripts((prev) => [newScript, ...prev]);
    setActiveScriptId(id);
  }, [scripts.length]);

  const handleDeleteScript = useCallback(
    (id: string) => {
      setScripts((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (next.length > 0 && activeScriptId === id) {
          setActiveScriptId(next[0].id);
        }
        return next;
      });
    },
    [activeScriptId]
  );

  const handleUpdateScript = useCallback(
    (id: string, patch: Partial<Pick<ScriptItem, 'title' | 'content'>>) => {
      setScripts((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: Date.now() } : s))
      );
    },
    []
  );

  const handleSelectPreset = useCallback((presetId: FilterPresetId) => {
    setActivePreset(presetId);
    const preset = FILTER_PRESETS.find((p) => p.id === presetId);
    setAdjustments({
      ...DEFAULT_ADJUSTMENTS,
      ...(preset?.defaultAdjustments ?? {}),
    });
  }, []);

  const handleResetFilters = useCallback(() => {
    setActivePreset('neutral');
    setAdjustments(DEFAULT_ADJUSTMENTS);
  }, []);

  const startElapsedTimer = useCallback(() => {
    if (elapsedTimerRef.current !== null) window.clearInterval(elapsedTimerRef.current);
    elapsedTimerRef.current = window.setInterval(() => {
      const pauseOffset =
        pausedDurationRef.current +
        (pauseStartedAtRef.current ? Date.now() - pauseStartedAtRef.current : 0);
      setElapsedSec((Date.now() - recordingStartRef.current - pauseOffset) / 1000);
    }, 100);
  }, []);

  const stopElapsedTimer = useCallback(() => {
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  // Begin MediaRecorder with HIGH bitrate & raw native bypass when possible
  const beginMediaRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const currentProfile = RECORDING_PROFILES[aspectRatio];
    const useDirect = canUseDirectNative && streamRef.current !== null;

    let combinedStream: MediaStream;
    let recWidth = currentProfile.width;
    let recHeight = currentProfile.height;
    let recFps = currentProfile.fps;

    if (useDirect && streamRef.current) {
      // Raw native camera stream bypass = zero Canvas re-encoding grain!
      combinedStream = streamRef.current;
      const vt = streamRef.current.getVideoTracks()[0];
      const s = vt?.getSettings();
      if (s?.width && s?.height) {
        recWidth = s.width;
        recHeight = s.height;
      }
      if (s?.frameRate) recFps = Math.round(s.frameRate);
    } else {
      const canvasStream = canvas.captureStream(30);
      const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      if (streamRef.current) {
        streamRef.current.getAudioTracks().forEach((track) => combinedTracks.push(track));
      }
      combinedStream = new MediaStream(combinedTracks);
    }

    const options: MediaRecorderOptions = {
      videoBitsPerSecond: 16_000_000, // Crisp 16 Mbps to eliminate grain/compression artifacts
      audioBitsPerSecond: 192_000,
    };
    if (codecInfo.mimeType) options.mimeType = codecInfo.mimeType;

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, options);
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }

    chunksRef.current = [];
    recordingStartRef.current = Date.now();
    pausedDurationRef.current = 0;
    pauseStartedAtRef.current = null;
    setElapsedSec(0);

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    recorder.onstop = () => {
      stopElapsedTimer();
      const totalDuration = Math.max(
        0.5,
        (Date.now() - recordingStartRef.current - pausedDurationRef.current) / 1000
      );
      const mimeType = recorder.mimeType || codecInfo.mimeType || 'video/webm';
      const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunksRef.current, { type: mimeType });
      const url = URL.createObjectURL(blob);

      const newClip: RecordedClip = {
        id: `clip-${Date.now()}`,
        title: `Take ${clips.length + 1} (${currentProfile.shortLabel})`,
        url,
        blob,
        mimeType,
        extension,
        aspectRatio: currentProfile.mode,
        width: recWidth,
        height: recHeight,
        fps: recFps,
        durationSec: totalDuration,
        sizeBytes: blob.size,
        createdAt: Date.now(),
        nativeDirect: useDirect,
      };

      setClips((prev) => [newClip, ...prev]);
      setRecordingState('idle');
      setInspectorTab('clips');
      setPrompter((prev) => ({ ...prev, playing: false }));
    };

    mediaRecorderRef.current = recorder;
    recorder.start(250);
    setRecordingState('recording');
    startElapsedTimer();

    if (prompter.autoResetOnRecord) setResetScrollToken((t) => t + 1);
    if (prompter.autoStartOnRecord && prompter.enabled) {
      setPrompter((prev) => ({ ...prev, playing: true }));
    }
  }, [
    aspectRatio,
    canUseDirectNative,
    clips.length,
    codecInfo.mimeType,
    prompter.autoResetOnRecord,
    prompter.autoStartOnRecord,
    prompter.enabled,
    startElapsedTimer,
    stopElapsedTimer,
  ]);

  const handleRecordToggle = useCallback(() => {
    if (recordingState === 'countdown') {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setCountdownValue(0);
      setRecordingState('idle');
      return;
    }

    if (recordingState === 'recording' || recordingState === 'paused') {
      mediaRecorderRef.current?.stop();
      return;
    }

    if (countdownSetting > 0) {
      setRecordingState('countdown');
      setCountdownValue(countdownSetting);
      let remaining = countdownSetting;
      if (prompter.autoResetOnRecord) setResetScrollToken((t) => t + 1);
      countdownTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setCountdownValue(0);
          beginMediaRecording();
        } else {
          setCountdownValue(remaining);
        }
      }, 1000);
    } else {
      beginMediaRecording();
    }
  }, [beginMediaRecording, countdownSetting, prompter.autoResetOnRecord, recordingState]);

  const handlePauseResumeRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (recordingState === 'recording' && rec.state === 'recording') {
      rec.pause();
      pauseStartedAtRef.current = Date.now();
      setRecordingState('paused');
      setPrompter((prev) => ({ ...prev, playing: false }));
    } else if (recordingState === 'paused' && rec.state === 'paused') {
      rec.resume();
      if (pauseStartedAtRef.current !== null) {
        pausedDurationRef.current += Date.now() - pauseStartedAtRef.current;
        pauseStartedAtRef.current = null;
      }
      setRecordingState('recording');
      if (prompter.autoStartOnRecord && prompter.enabled) {
        setPrompter((prev) => ({ ...prev, playing: true }));
      }
    }
  }, [prompter.autoStartOnRecord, prompter.enabled, recordingState]);

  const handleDownloadClip = useCallback(
    async (clip: RecordedClip) => {
      showToast('info', 'Saving to Gallery...', `${clip.title} (0%)`, 15000);
      const result = await saveRecordedClip(clip, (pct) => {
        showToast('info', 'Saving to Gallery...', `${clip.title} (${pct}%)`, 15000);
      });
      if (result.ok) {
        showToast(
          'success',
          'Saved to Gallery!',
          result.message || `Saved to ${result.location || 'Movies/AddyStudio'}`,
          6000
        );
      } else {
        showToast('error', 'Download failed', result.message, 6500);
      }
    },
    [showToast]
  );

  const handleDeleteClip = useCallback((id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((c) => c.id !== id);
    });
  }, []);

  const handleRenameClip = useCallback((id: string, title: string) => {
    setClips((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
    setPreviewClip((prev) => (prev && prev.id === id ? { ...prev, title } : prev));
  }, []);

  const openMobileTab = (tab: InspectorTab) => {
    if (mobileSheetOpen && inspectorTab === tab) {
      setMobileSheetOpen(false);
    } else {
      setInspectorTab(tab);
      setMobileSheetOpen(true);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (isTyping || previewClip) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setPrompter((prev) => ({ ...prev, playing: !prev.playing }));
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleRecordToggle();
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        setPrompter((prev) => ({
          ...prev,
          enabled: !prev.enabled,
          playing: !prev.enabled ? prev.playing : false,
        }));
      } else if (e.key === '[') {
        setPrompter((prev) => ({ ...prev, speedPxPerSec: Math.max(15, prev.speedPxPerSec - 8) }));
      } else if (e.key === ']') {
        setPrompter((prev) => ({ ...prev, speedPxPerSec: Math.min(160, prev.speedPxPerSec + 8) }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRecordToggle, previewClip]);

  useEffect(() => {
    return () => {
      stopElapsedTimer();
      if (countdownTimerRef.current !== null) window.clearInterval(countdownTimerRef.current);
      stopMediaStream();
    };
  }, [stopElapsedTimer, stopMediaStream]);

  const cycleGrid = () => {
    const order: GridOverlayMode[] = ['off', 'thirds', 'cross', 'safe'];
    setGridMode(order[(order.indexOf(gridMode) + 1) % order.length]);
  };

  const cycleCountdown = () => {
    const order: (0 | 3 | 5)[] = [0, 3, 5];
    setCountdownSetting(order[(order.indexOf(countdownSetting) + 1) % order.length]);
  };

  const isLocked = recordingState === 'recording' || recordingState === 'paused';
  const zoomMax = hwZoom.supported ? hwZoom.max : 4;
  const zoomMin = hwZoom.supported ? hwZoom.min : 1;

  const renderInspectorBody = () => (
    <>
      {inspectorTab === 'script' && (
        <ScriptPanel
          scripts={scripts}
          activeScriptId={activeScriptId}
          settings={prompter}
          onSelectScript={setActiveScriptId}
          onCreateScript={handleCreateScript}
          onDeleteScript={handleDeleteScript}
          onUpdateScript={handleUpdateScript}
          onUpdateSettings={updatePrompter}
          onResetScroll={() => setResetScrollToken((t) => t + 1)}
        />
      )}
      {inspectorTab === 'filters' && (
        <FiltersPanel
          activePreset={activePreset}
          adjustments={adjustments}
          onSelectPreset={handleSelectPreset}
          onChangeAdjustments={(patch) => setAdjustments((prev) => ({ ...prev, ...patch }))}
          onResetAll={handleResetFilters}
        />
      )}
      {inspectorTab === 'clips' && (
        <ClipsPanel
          clips={clips}
          onPreviewClip={setPreviewClip}
          onDownloadClip={handleDownloadClip}
          onDeleteClip={handleDeleteClip}
        />
      )}
    </>
  );

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#0D0E10] text-zinc-100">
      {/* Hidden source video element fed into native/compositor pipeline */}
      <video ref={videoRef} playsInline muted className="hidden" />

      {/* Main Layout: Full-bleed camera on mobile + side inspector on desktop */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Center Viewfinder Stage */}
        <main className="relative flex min-w-0 flex-1 flex-col items-center justify-center overflow-hidden bg-black">
          {/* Floating Slim Top HUD Bar (Stitch OLED Glassmorphism) */}
          <header className="pointer-events-auto absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-3 pb-3 pt-[max(0.65rem,env(safe-area-inset-top))] sm:px-4">
            {/* Brand + Quality Pill */}
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#0D0E10]/70 backdrop-blur-md">
                <Camera className="h-3.5 w-3.5 text-rose-400" />
              </div>

              <span className="text-xs font-semibold tracking-tight text-white">Addy Studio</span>

              {/* Quality badge */}
              <div className="flex items-center gap-1.5 rounded-full border border-white/12 bg-[#0D0E10]/65 px-2.5 py-1 font-mono-nums text-[10px] font-medium text-zinc-200 backdrop-blur-md">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    canUseDirectNative ? 'bg-emerald-400' : 'bg-[#69D8D4]'
                  }`}
                />
                <span>
                  {canUseDirectNative
                    ? `NATIVE ${nativeInfo || 'HD'}`
                    : '9:16 • 1080p'}
                </span>
              </div>
            </div>

            {/* Right Quick Controls: Teleprompter Orientation, Demo Feed, Desktop Inspector */}
            <div className="flex items-center gap-1.5">
              {/* Cycle Teleprompter Orientation (Auto / 0° / 90° / -90° / 180°) */}
              <button
                type="button"
                onClick={() => {
                  const idx = ROTATION_MODES.indexOf(prompter.rotationMode);
                  const next = ROTATION_MODES[(idx + 1) % ROTATION_MODES.length];
                  updatePrompter({
                    rotationMode: next,
                    autoRotate: next === 'auto',
                  });
                }}
                className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 font-mono-nums text-[11px] font-medium backdrop-blur-md transition ${
                  prompter.rotationMode === 'auto'
                    ? 'border-[#69D8D4]/40 bg-[#69D8D4]/15 text-[#69D8D4]'
                    : 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                }`}
                title="Change teleprompter orientation (Auto / 0° / 90° / -90° / 180°)"
              >
                {prompter.rotationMode === 'auto' ? (
                  <RotateCw className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>
                  {prompter.rotationMode === 'auto'
                    ? `Auto ${detectedAngle}°`
                    : `${prompter.rotationMode}°`}
                </span>
              </button>

              {/* Demo Feed toggle */}
              <button
                type="button"
                disabled={isLocked}
                onClick={() => setUseDemoFeed((d) => !d)}
                className={`hidden h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium backdrop-blur-md transition sm:inline-flex disabled:opacity-40 ${
                  useDemoFeed
                    ? 'border-indigo-400/50 bg-indigo-500/25 text-indigo-200'
                    : 'border-white/15 bg-[#0D0E10]/70 text-zinc-300 hover:text-white'
                }`}
                title="Toggle Demo Studio Feed"
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>{useDemoFeed ? 'Demo' : 'Cam'}</span>
              </button>

              {/* Desktop Inspector toggle */}
              <button
                type="button"
                onClick={() => setDesktopInspectorOpen((o) => !o)}
                className="hidden h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0D0E10]/70 text-zinc-200 backdrop-blur-md transition hover:bg-white/15 lg:flex"
                title={desktopInspectorOpen ? 'Hide side panel' : 'Show side panel'}
              >
                {desktopInspectorOpen ? (
                  <PanelRightClose className="h-4 w-4" />
                ) : (
                  <PanelRightOpen className="h-4 w-4" />
                )}
              </button>
            </div>
          </header>

          {/* Viewfinder Canvas Container (9:16 Vertical) */}
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black transition-all duration-300 lg:aspect-[9/16] lg:h-[calc(100dvh-8.5rem)] lg:w-auto lg:rounded-2xl lg:border lg:border-white/10">
            <canvas
              ref={canvasRef}
              width={profile.width}
              height={profile.height}
              className="h-full w-full object-cover lg:object-contain"
            />

            <GridOverlay mode={gridMode} />

            {/* Auto-rotating Teleprompter Overlay (never burned into recorded video) */}
            <div className="pointer-events-none absolute inset-x-0 top-12 bottom-36 z-20 lg:top-2 lg:bottom-4">
              <div className="relative h-full w-full">
                <TeleprompterOverlay
                  scriptText={activeScript?.content ?? ''}
                  settings={prompter}
                  detectedAngle={detectedAngle}
                  resetToken={resetScrollToken}
                  onUpdateSettings={updatePrompter}
                />
              </div>
            </div>

            {/* Active REC / PAUSED badge */}
            {(recordingState === 'recording' || recordingState === 'paused') && (
              <div className="pointer-events-none absolute left-3 top-14 z-30 flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-3 py-1 backdrop-blur-md lg:top-3">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    recordingState === 'recording'
                      ? 'animate-rec-pulse bg-red-500'
                      : 'bg-amber-400'
                  }`}
                />
                <span className="font-mono-nums text-xs font-semibold text-white">
                  {recordingState === 'paused' ? 'PAUSED' : 'REC'} {formatDuration(elapsedSec)}
                </span>
              </div>
            )}

            {/* Countdown overlay */}
            {recordingState === 'countdown' && countdownValue > 0 && (
              <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-[2px]">
                <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-red-400/70 bg-black/75 shadow-2xl">
                  <span className="font-mono-nums text-6xl font-bold text-white">
                    {countdownValue}
                  </span>
                </div>
              </div>
            )}

            {/* Camera error prompt */}
            {cameraError && !useDemoFeed && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#0D0E10]/95 p-6 text-center backdrop-blur-sm">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-rose-400">
                  <CameraOff className="h-5 w-5" />
                </div>
                <div className="max-w-sm space-y-1">
                  <p className="text-sm font-semibold text-white">Camera access needed</p>
                  <p className="text-xs leading-relaxed text-zinc-400">{cameraError}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={startCamera}
                    className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
                  >
                    Retry Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseDemoFeed(true)}
                    className="rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                  >
                    Use Demo Feed
                  </button>
                </div>
              </div>
            )}

            {!cameraReady && !cameraError && !useDemoFeed && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60">
                <span className="rounded-full border border-white/10 bg-zinc-900/90 px-3.5 py-1.5 text-xs text-zinc-300">
                  Starting camera...
                </span>
              </div>
            )}
          </div>

          {/* Floating Bottom Zoom + Thumb-Friendly Shutter Dock */}
          <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-4">
            {/* Floating Zoom Pills + Expandable Smooth Slider */}
            <div className="flex flex-col items-center gap-1.5">
              {showZoomSlider && (
                <div className="flex w-60 items-center gap-2 rounded-full border border-white/15 bg-[#0D0E10]/80 px-3 py-1.5 backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={() => updateZoom(zoom - 0.2)}
                    className="text-zinc-300 hover:text-white"
                    title="Zoom Out"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="range"
                    min={zoomMin}
                    max={zoomMax}
                    step={hwZoom.step || 0.1}
                    value={zoom}
                    onChange={(e) => updateZoom(Number(e.target.value))}
                    className="studio-slider flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => updateZoom(zoom + 0.2)}
                    className="text-zinc-300 hover:text-white"
                    title="Zoom In"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1 rounded-full border border-white/15 bg-[#0D0E10]/75 p-1 backdrop-blur-xl">
                {zoomPresets.map((preset) => {
                  const active = Math.abs(zoom - preset) < 0.08;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        if (active) {
                          setShowZoomSlider((s) => !s);
                        } else {
                          updateZoom(preset);
                        }
                      }}
                      className={`min-w-[36px] rounded-full px-2 py-0.5 font-mono-nums text-[11px] font-semibold transition ${
                        active
                          ? 'bg-amber-400 text-zinc-950'
                          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                      }`}
                      title={`Zoom ${preset}× (tap again for fine slider)`}
                    >
                      {preset % 1 === 0 ? `${preset}×` : `${preset.toFixed(1)}×`}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowZoomSlider((s) => !s)}
                  className={`rounded-full px-2 py-0.5 font-mono-nums text-[10px] transition ${
                    showZoomSlider ? 'bg-white/20 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                  title="Toggle Zoom Slider"
                >
                  {zoom.toFixed(1)}×
                </button>
              </div>
            </div>

            {/* Main Shutter Dock */}
            <div className="flex w-full max-w-md items-center justify-between gap-1 rounded-full border border-white/15 bg-[#0D0E10]/80 px-2.5 py-2 shadow-2xl backdrop-blur-xl">
              {/* Left cluster: Mic + Countdown */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!hasAudioTrack && !useDemoFeed) {
                      startCamera();
                      return;
                    }
                    setMicMuted((m) => !m);
                  }}
                  className={`flex h-10 items-center gap-1.5 rounded-full px-2.5 text-xs transition ${
                    !hasAudioTrack && !useDemoFeed
                      ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50'
                      : micMuted
                      ? 'bg-red-500/20 text-red-300'
                      : 'bg-white/8 text-zinc-200 hover:bg-white/15'
                  }`}
                  title={
                    !hasAudioTrack && !useDemoFeed
                      ? 'No mic attached — tap to retry microphone'
                      : micMuted
                      ? 'Unmute mic'
                      : 'Mute mic'
                  }
                >
                  {micMuted || (!hasAudioTrack && !useDemoFeed) ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                  {!hasAudioTrack && !useDemoFeed ? (
                    <span className="text-[10px] font-semibold">Retry</span>
                  ) : (
                    <div className="hidden h-2 w-8 overflow-hidden rounded-full bg-black/60 sm:flex">
                      <div
                        className={`h-full rounded-full transition-all duration-75 ${
                          micMuted ? 'bg-red-500/30' : 'bg-emerald-400'
                        }`}
                        style={{
                          width: `${micMuted ? 0 : Math.max(10, Math.round(audioLevel * 100))}%`,
                        }}
                      />
                    </div>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isLocked}
                  onClick={cycleCountdown}
                  className="flex h-10 items-center gap-1 rounded-full bg-white/8 px-2.5 font-mono-nums text-[11px] text-zinc-200 transition hover:bg-white/15 disabled:opacity-40"
                  title="Countdown timer"
                >
                  <Timer className="h-3.5 w-3.5 text-zinc-400" />
                  <span>{countdownSetting === 0 ? 'Off' : `${countdownSetting}s`}</span>
                </button>
              </div>

              {/* Center: Switch Camera + Record Shutter (+ Pause/Resume when active) */}
              <div className="flex items-center gap-2">
                {isLocked ? (
                  <button
                    type="button"
                    onClick={handlePauseResumeRecording}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                    title={recordingState === 'paused' ? 'Resume' : 'Pause'}
                  >
                    {recordingState === 'paused' ? (
                      <Play className="h-4 w-4 fill-current" />
                    ) : (
                      <Pause className="h-4 w-4 fill-current" />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={useDemoFeed}
                    onClick={handleFlipCamera}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white transition hover:bg-white/20 disabled:opacity-40"
                    title={
                      cameraFacing === 'user'
                        ? 'Switch to Back Camera'
                        : 'Switch to Front Camera'
                    }
                  >
                    <SwitchCamera className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleRecordToggle}
                  className={`flex h-14 w-14 items-center justify-center rounded-full border-[3px] transition active:scale-95 ${
                    recordingState === 'recording' || recordingState === 'paused'
                      ? 'border-red-400 bg-red-500/20'
                      : recordingState === 'countdown'
                      ? 'border-amber-400 bg-amber-500/20'
                      : 'border-white/90 bg-transparent'
                  }`}
                  title={
                    recordingState === 'idle'
                      ? 'Record (R)'
                      : recordingState === 'countdown'
                      ? 'Cancel (R)'
                      : 'Stop (R)'
                  }
                >
                  {recordingState === 'recording' || recordingState === 'paused' ? (
                    <Square className="h-5 w-5 fill-[#EF4444] text-[#EF4444]" />
                  ) : (
                    <span className="h-10 w-10 rounded-full bg-[#EF4444] shadow-lg shadow-red-500/40" />
                  )}
                </button>
              </div>

              {/* Right cluster: Mirror (manual), Grid, Mobile Drawer triggers */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMirrorCamera((m) => !m)}
                  className={`hidden h-10 w-10 items-center justify-center rounded-full transition sm:flex ${
                    mirrorCamera
                      ? 'bg-[#69D8D4]/25 text-[#69D8D4]'
                      : 'bg-white/8 text-zinc-300 hover:bg-white/15'
                  }`}
                  title="Flip / Mirror video manually"
                >
                  <FlipHorizontal2 className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={cycleGrid}
                  className={`hidden h-10 w-10 items-center justify-center rounded-full transition md:flex ${
                    gridMode !== 'off'
                      ? 'bg-white/25 text-white'
                      : 'bg-white/8 text-zinc-300 hover:bg-white/15'
                  }`}
                  title="Composition grid"
                >
                  <Grid3X3 className="h-4 w-4" />
                </button>

                {/* Mobile quick sheet buttons */}
                <button
                  type="button"
                  onClick={() => openMobileTab('script')}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/8 text-zinc-200 transition hover:bg-white/15 lg:hidden"
                  title="Scripts & Teleprompter"
                >
                  <ScrollText className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openMobileTab('filters')}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/8 text-zinc-200 transition hover:bg-white/15 lg:hidden"
                  title="Color Filters"
                >
                  <Sparkles className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openMobileTab('clips')}
                  className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white/8 text-zinc-200 transition hover:bg-white/15 lg:hidden"
                  title="Recorded Clips"
                >
                  <Film className="h-4 w-4" />
                  {clips.length > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF4444] px-1 font-mono-nums text-[9px] font-bold text-white">
                      {clips.length}
                    </span>
                  )}
                </button>

                {/* Desktop prompter quick toggle */}
                <button
                  type="button"
                  onClick={() =>
                    updatePrompter({
                      enabled: !prompter.enabled,
                      playing: !prompter.enabled ? prompter.playing : false,
                    })
                  }
                  className={`hidden h-10 items-center gap-1 rounded-full px-3 text-xs font-medium transition lg:flex ${
                    prompter.enabled
                      ? 'bg-[#69D8D4]/20 text-[#69D8D4]'
                      : 'bg-white/8 text-zinc-300 hover:bg-white/15'
                  }`}
                  title="Toggle Teleprompter (T)"
                >
                  <ScrollText className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </main>

        {/* Desktop Right Studio Inspector Drawer */}
        {desktopInspectorOpen && (
          <aside className="hidden w-[340px] shrink-0 flex-col border-l border-zinc-800/80 bg-[#121315] lg:flex xl:w-[360px]">
            <div className="flex shrink-0 border-b border-zinc-800/80 p-2">
              {[
                { id: 'script' as const, label: 'Script', icon: ScrollText },
                { id: 'filters' as const, label: 'Filters', icon: Sparkles },
                {
                  id: 'clips' as const,
                  label: `Clips${clips.length ? ` (${clips.length})` : ''}`,
                  icon: Film,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = inspectorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInspectorTab(tab.id)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition ${
                      active
                        ? 'bg-zinc-800 text-white shadow-sm'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">{renderInspectorBody()}</div>

            {/* Device selectors & shortcut footer */}
            <div className="flex shrink-0 flex-col gap-2 border-t border-zinc-800/80 px-3 py-2 text-[10px] text-zinc-500">
              {!useDemoFeed && (videoDevices.length > 1 || audioDevices.length > 1) && (
                <div className="flex gap-1.5">
                  {videoDevices.length > 1 && (
                    <select
                      disabled={isLocked}
                      value={selectedVideoId}
                      onChange={(e) => setSelectedVideoId(e.target.value)}
                      className="min-w-0 flex-1 truncate rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-300 outline-none"
                    >
                      <option value="">Default ({cameraFacing === 'user' ? 'Front' : 'Back'})</option>
                      {videoDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Camera ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  )}
                  {audioDevices.length > 1 && (
                    <select
                      disabled={isLocked}
                      value={selectedAudioId}
                      onChange={(e) => setSelectedAudioId(e.target.value)}
                      className="min-w-0 flex-1 truncate rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-300 outline-none"
                    >
                      {audioDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Mic ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>
                    v{APP_VERSION} • {codecInfo.label}
                  </span>
                </div>
                <div className="flex items-center gap-1 font-mono-nums">
                  <kbd className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-400">R</kbd>Rec
                  <kbd className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-400">Space</kbd>Scroll
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* Mobile Slide-Up Bottom Sheet Drawer */}
        {mobileSheetOpen && (
          <div
            className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-[2px] animate-fade-in lg:hidden"
            onClick={() => setMobileSheetOpen(false)}
          >
            <div
              className="flex max-h-[72dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-white/15 bg-[#121315] shadow-2xl animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drag handle + Tab header */}
              <div className="flex flex-col items-center border-b border-zinc-800/80 px-3 pt-2 pb-2">
                <div className="mb-2 h-1 w-10 rounded-full bg-zinc-700" />
                <div className="flex w-full items-center gap-1.5">
                  <div className="flex flex-1 gap-1 rounded-xl bg-zinc-900/90 p-1">
                    {[
                      { id: 'script' as const, label: 'Script', icon: ScrollText },
                      { id: 'filters' as const, label: 'Filters', icon: Sparkles },
                      {
                        id: 'clips' as const,
                        label: `Clips${clips.length ? ` (${clips.length})` : ''}`,
                        icon: Film,
                      },
                    ].map((tab) => {
                      const Icon = tab.icon;
                      const active = inspectorTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setInspectorTab(tab.id)}
                          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                            active ? 'bg-zinc-800 text-white' : 'text-zinc-400'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileSheetOpen(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-zinc-300"
                    title="Close drawer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {renderInspectorBody()}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clip Review Modal */}
      <ClipPreviewModal
        clip={previewClip}
        onClose={() => setPreviewClip(null)}
        onRename={handleRenameClip}
        onDownload={handleDownloadClip}
        onDelete={handleDeleteClip}
      />

      {/* Download / Status Popup Toast */}
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {/* GitHub Release Auto-Update Popup Card */}
      <UpdateModal update={updateInfo} onDismiss={() => setUpdateInfo(null)} />
    </div>
  );
}

export default App;
