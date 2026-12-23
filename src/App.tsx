import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Film,
  FlipHorizontal2,
  Grid3X3,
  Mic,
  MicOff,
  Monitor,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RectangleHorizontal,
  RectangleVertical,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  Square,
  Timer,
} from 'lucide-react';
import {
  AspectRatioMode,
  ColorAdjustments,
  FilterPresetId,
  GridOverlayMode,
  InspectorTab,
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

const INITIAL_PROMPTER: TeleprompterSettings = {
  enabled: true,
  playing: false,
  speedPxPerSec: 42,
  fontSizePx: 28,
  opacity: 0.62,
  widthPercent: 72,
  verticalAlign: 'top',
  mirrorX: false,
  mirrorY: false,
  showGuideBar: true,
  autoStartOnRecord: true,
  autoResetOnRecord: true,
};

export function App() {
  // Core studio mode
  const [aspectRatio, setAspectRatio] = useState<AspectRatioMode>('16:9');
  const [gridMode, setGridMode] = useState<GridOverlayMode>('off');
  const [mirrorCamera, setMirrorCamera] = useState(true);
  const [countdownSetting, setCountdownSetting] = useState<0 | 3 | 5>(3);
  const [micMuted, setMicMuted] = useState(false);
  const [useDemoFeed, setUseDemoFeed] = useState(false);

  // Device state
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [selectedAudioId, setSelectedAudioId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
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

  // UI chrome
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('script');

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

  // Latest render params stored in ref so animation loop stays lock-free
  const renderParamsRef = useRef({
    aspectRatio,
    mirrorCamera,
    filterString: buildCanvasFilter(activePreset, adjustments),
    vignette: adjustments.vignette,
    useDemoFeed,
  });

  const codecInfo = useMemo(() => selectBestCodec(), []);
  const profile = RECORDING_PROFILES[aspectRatio];
  const activeScript = scripts.find((s) => s.id === activeScriptId) ?? scripts[0];

  useEffect(() => {
    renderParamsRef.current = {
      aspectRatio,
      mirrorCamera,
      filterString: buildCanvasFilter(activePreset, adjustments),
      vignette: adjustments.vignette,
      useDemoFeed,
    };
  }, [aspectRatio, mirrorCamera, activePreset, adjustments, useDemoFeed]);

  // Persist scripts
  useEffect(() => {
    saveScripts(scripts);
  }, [scripts]);

  // Enumerate cameras & mics
  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const mics = devices.filter((d) => d.kind === 'audioinput');
      setVideoDevices(cams);
      setAudioDevices(mics);
      if (!selectedVideoId && cams[0]) setSelectedVideoId(cams[0].deviceId);
      if (!selectedAudioId && mics[0]) setSelectedAudioId(mics[0].deviceId);
    } catch {
      // Ignore device listing errors
    }
  }, [selectedAudioId, selectedVideoId]);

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
    setAudioLevel(0);
  }, []);

  // Start camera & mic with ideal 1080p 30fps constraints
  const startCamera = useCallback(async () => {
    if (useDemoFeed) {
      stopMediaStream();
      setCameraError(null);
      setCameraReady(true);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable in this browser. Using Demo Studio Feed.');
      setUseDemoFeed(true);
      return;
    }

    stopMediaStream();
    setCameraError(null);

    const target = RECORDING_PROFILES[aspectRatio];
    const videoConstraints: MediaTrackConstraints = {
      width: { ideal: target.width },
      height: { ideal: target.height },
      frameRate: { ideal: 30, max: 30 },
      ...(selectedVideoId ? { deviceId: { exact: selectedVideoId } } : { facingMode: 'user' }),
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

      // Apply current mute state
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !micMuted;
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      // Setup Web Audio analyser for live mic level meter
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to access camera/microphone.';
      setCameraError(msg);
      setCameraReady(false);
    }
  }, [aspectRatio, micMuted, refreshDevices, selectedAudioId, selectedVideoId, stopMediaStream, useDemoFeed]);

  // Boot camera when mount / device / aspectRatio / demo changes (only when not recording)
  useEffect(() => {
    if (recordingState === 'recording' || recordingState === 'paused') return;
    startCamera();
    return () => {
      stopMediaStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVideoId, selectedAudioId, aspectRatio, useDemoFeed]);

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

  // 30fps Canvas compositor loop (strict 1920x1080 or 1080x1920 output)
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
            });
          } else {
            drawDemoFrameToCanvas(ctx, prof.width, prof.height, (now - startTs) / 1000, {
              filter: params.filterString,
              vignette: params.vignette,
              label: `${prof.width}×${prof.height} • 30fps`,
            });
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Helper: update teleprompter settings
  const updatePrompter = useCallback((patch: Partial<TeleprompterSettings>) => {
    setPrompter((prev) => ({ ...prev, ...patch }));
  }, []);

  // Script CRUD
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

  // Filter selection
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

  // Recording elapsed timer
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

  // Actual MediaRecorder start
  const beginMediaRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const currentProfile = RECORDING_PROFILES[aspectRatio];
    const canvasStream = canvas.captureStream(30);

    // Attach mic audio track if live camera stream exists
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        combinedTracks.push(track);
      });
    }

    const combinedStream = new MediaStream(combinedTracks);
    const options: MediaRecorderOptions = {
      videoBitsPerSecond: 8_000_000, // Crisp 8 Mbps for 1080p 30fps
      audioBitsPerSecond: 128_000,
    };
    if (codecInfo.mimeType) {
      options.mimeType = codecInfo.mimeType;
    }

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
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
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
        width: currentProfile.width,
        height: currentProfile.height,
        fps: currentProfile.fps,
        durationSec: totalDuration,
        sizeBytes: blob.size,
        createdAt: Date.now(),
      };

      setClips((prev) => [newClip, ...prev]);
      setRecordingState('idle');
      setInspectorTab('clips');
      setInspectorOpen(true);

      // Pause prompter on stop
      setPrompter((prev) => ({ ...prev, playing: false }));
    };

    mediaRecorderRef.current = recorder;
    recorder.start(250);
    setRecordingState('recording');
    startElapsedTimer();

    // Sync teleprompter with recording start
    if (prompter.autoResetOnRecord) {
      setResetScrollToken((t) => t + 1);
    }
    if (prompter.autoStartOnRecord && prompter.enabled) {
      setPrompter((prev) => ({ ...prev, playing: true }));
    }
  }, [
    aspectRatio,
    clips.length,
    codecInfo.mimeType,
    prompter.autoResetOnRecord,
    prompter.autoStartOnRecord,
    prompter.enabled,
    startElapsedTimer,
    stopElapsedTimer,
  ]);

  // Toggle record / stop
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

    // Start countdown or immediate recording
    if (countdownSetting > 0) {
      setRecordingState('countdown');
      setCountdownValue(countdownSetting);
      let remaining = countdownSetting;
      if (prompter.autoResetOnRecord) {
        setResetScrollToken((t) => t + 1);
      }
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

  // Pause / resume active recording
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

  // Download clip
  const handleDownloadClip = useCallback((clip: RecordedClip) => {
    const a = document.createElement('a');
    a.href = clip.url;
    const safeTitle = clip.title.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
    a.download = `${safeTitle}-${clip.width}x${clip.height}-${clip.fps}fps.${clip.extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  // Delete clip
  const handleDeleteClip = useCallback((id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((c) => c.id !== id);
    });
  }, []);

  // Rename clip
  const handleRenameClip = useCallback((id: string, title: string) => {
    setClips((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
    setPreviewClip((prev) => (prev && prev.id === id ? { ...prev, title } : prev));
  }, []);

  // Keyboard shortcuts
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

  // Cleanup timers and URLs on unmount
  useEffect(() => {
    return () => {
      stopElapsedTimer();
      if (countdownTimerRef.current !== null) window.clearInterval(countdownTimerRef.current);
      stopMediaStream();
    };
  }, [stopElapsedTimer, stopMediaStream]);

  const cycleGrid = () => {
    const order: GridOverlayMode[] = ['off', 'thirds', 'cross', 'safe'];
    const idx = order.indexOf(gridMode);
    setGridMode(order[(idx + 1) % order.length]);
  };

  const cycleCountdown = () => {
    const order: (0 | 3 | 5)[] = [0, 3, 5];
    const idx = order.indexOf(countdownSetting);
    setCountdownSetting(order[(idx + 1) % order.length]);
  };

  const isLocked = recordingState === 'recording' || recordingState === 'paused';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Hidden source video element fed into 1080p 30fps compositor canvas */}
      <video ref={videoRef} playsInline muted className="hidden" />

      {/* Top Studio Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-950/95 px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-fuchsia-600 shadow-lg shadow-rose-500/20">
            <Camera className="h-4 w-4 text-white" />
          </div>
          <div className="hidden sm:block">
            <h1 className="text-sm font-semibold tracking-tight text-white">Addy Studio</h1>
            <p className="text-[10px] text-zinc-400">Dual-Aspect Camera & Teleprompter</p>
          </div>
        </div>

        {/* Aspect Ratio Switcher: 16:9 Landscape / 9:16 Vertical */}
        <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1">
          {(['16:9', '9:16'] as AspectRatioMode[]).map((mode) => {
            const active = aspectRatio === mode;
            const Icon = mode === '16:9' ? RectangleHorizontal : RectangleVertical;
            return (
              <button
                key={mode}
                type="button"
                disabled={isLocked}
                onClick={() => setAspectRatio(mode)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                  active
                    ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
                title={RECORDING_PROFILES[mode].description}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{mode}</span>
                <span className="hidden text-[10px] opacity-70 md:inline">
                  {mode === '16:9' ? 'Landscape' : 'Vertical'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right Status & Inspector Toggle */}
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 font-mono-nums text-[11px] text-zinc-300 lg:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>
              {profile.width}×{profile.height} • {profile.fps}fps
            </span>
          </div>

          <button
            type="button"
            onClick={() => setUseDemoFeed((d) => !d)}
            disabled={isLocked}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition disabled:opacity-50 ${
              useDemoFeed
                ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100'
            }`}
            title="Switch between live camera and Demo Studio Feed"
          >
            {useDemoFeed ? <Monitor className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{useDemoFeed ? 'Demo Feed' : 'Camera'}</span>
          </button>

          <button
            type="button"
            onClick={() => setInspectorOpen((o) => !o)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
            title={inspectorOpen ? 'Hide side panel' : 'Show side panel'}
          >
            {inspectorOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Center Viewfinder Stage */}
        <main className="relative flex min-w-0 flex-1 flex-col items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_center,_#18181b_0%,_#09090b_70%)] p-3 sm:p-5">
          {/* Camera / Device bar */}
          {!useDemoFeed && (videoDevices.length > 1 || audioDevices.length > 1) && (
            <div className="mb-2 flex max-w-full flex-wrap items-center justify-center gap-2 text-[11px]">
              {videoDevices.length > 1 && (
                <select
                  disabled={isLocked}
                  value={selectedVideoId}
                  onChange={(e) => setSelectedVideoId(e.target.value)}
                  className="max-w-[200px] truncate rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 py-1 text-zinc-300 outline-none focus:border-zinc-600"
                >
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
                  className="max-w-[200px] truncate rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 py-1 text-zinc-300 outline-none focus:border-zinc-600"
                >
                  {audioDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Microphone ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Viewfinder Frame */}
          <div
            className={`relative flex items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 bg-black shadow-2xl transition-all duration-300 ${
              aspectRatio === '16:9'
                ? 'aspect-video w-full max-h-[calc(100vh-12rem)] max-w-[1160px]'
                : 'aspect-[9/16] h-[calc(100vh-11.5rem)] max-w-full'
            }`}
          >
            {/* Compositor Canvas (exact 1920x1080 or 1080x1920) */}
            <canvas
              ref={canvasRef}
              width={profile.width}
              height={profile.height}
              className="h-full w-full object-contain"
            />

            {/* Composition Grid Overlay */}
            <GridOverlay mode={gridMode} />

            {/* Floating Teleprompter Overlay (NOT burned into recorded canvas) */}
            <TeleprompterOverlay
              scriptText={activeScript?.content ?? ''}
              settings={prompter}
              aspectRatio={aspectRatio}
              resetToken={resetScrollToken}
              onUpdateSettings={updatePrompter}
            />

            {/* Top-left REC status pill */}
            {(recordingState === 'recording' || recordingState === 'paused') && (
              <div className="pointer-events-none absolute left-3 top-3 z-30 flex items-center gap-2 rounded-full border border-white/15 bg-black/70 px-3 py-1 backdrop-blur-md">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    recordingState === 'recording'
                      ? 'animate-rec-pulse bg-rose-500'
                      : 'bg-amber-400'
                  }`}
                />
                <span className="font-mono-nums text-xs font-semibold text-white">
                  {recordingState === 'paused' ? 'PAUSED' : 'REC'} {formatDuration(elapsedSec)}
                </span>
              </div>
            )}

            {/* Top-right resolution tag inside viewfinder */}
            <div className="pointer-events-none absolute right-3 top-3 z-30 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 font-mono-nums text-[10px] font-medium text-zinc-200 backdrop-blur-sm">
              1080p • 30fps
            </div>

            {/* Countdown overlay */}
            {recordingState === 'countdown' && countdownValue > 0 && (
              <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-[2px]">
                <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-rose-400/70 bg-black/70 shadow-2xl">
                  <span className="font-mono-nums text-6xl font-bold text-white">
                    {countdownValue}
                  </span>
                </div>
              </div>
            )}

            {/* Camera error prompt */}
            {cameraError && !useDemoFeed && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-zinc-950/90 p-6 text-center backdrop-blur-sm">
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
                    className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
                  >
                    Retry Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseDemoFeed(true)}
                    className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                  >
                    Use Demo Studio Feed
                  </button>
                </div>
              </div>
            )}

            {/* Waiting for camera indicator */}
            {!cameraReady && !cameraError && !useDemoFeed && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60">
                <span className="rounded-full bg-zinc-900/90 px-3 py-1.5 text-xs text-zinc-300">
                  Starting camera...
                </span>
              </div>
            )}
          </div>

          {/* Floating Bottom Control Dock */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-zinc-800/90 bg-zinc-900/85 px-3 py-2 shadow-xl backdrop-blur-md">
            {/* Mic Mute + live meter */}
            <button
              type="button"
              onClick={() => setMicMuted((m) => !m)}
              className={`flex h-9 items-center gap-2 rounded-xl px-2.5 text-xs font-medium transition ${
                micMuted
                  ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                  : 'bg-zinc-800/80 text-zinc-200 hover:bg-zinc-800'
              }`}
              title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <div className="flex h-3 w-12 items-center gap-0.5 overflow-hidden rounded-full bg-zinc-950 p-0.5">
                <div
                  className={`h-full rounded-full transition-all duration-75 ${
                    micMuted ? 'bg-rose-500/30' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${micMuted ? 0 : Math.max(8, Math.round(audioLevel * 100))}%` }}
                />
              </div>
            </button>

            {/* Countdown */}
            <button
              type="button"
              disabled={isLocked}
              onClick={cycleCountdown}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-zinc-800/80 px-2.5 font-mono-nums text-xs text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-40"
              title="Countdown timer before recording"
            >
              <Timer className="h-4 w-4 text-zinc-400" />
              <span>{countdownSetting === 0 ? 'Off' : `${countdownSetting}s`}</span>
            </button>

            {/* Pause / Resume while recording */}
            {isLocked && (
              <button
                type="button"
                onClick={handlePauseResumeRecording}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-800 text-white transition hover:bg-zinc-700"
                title={recordingState === 'paused' ? 'Resume recording' : 'Pause recording'}
              >
                {recordingState === 'paused' ? (
                  <Play className="h-4 w-4 fill-current" />
                ) : (
                  <Pause className="h-4 w-4 fill-current" />
                )}
              </button>
            )}

            {/* Main Record / Stop Shutter Button */}
            <button
              type="button"
              onClick={handleRecordToggle}
              className={`mx-1 flex h-12 w-12 items-center justify-center rounded-full border-2 transition ${
                recordingState === 'recording' || recordingState === 'paused'
                  ? 'border-rose-400 bg-rose-500/20 hover:bg-rose-500/30'
                  : recordingState === 'countdown'
                  ? 'border-amber-400 bg-amber-500/20'
                  : 'border-white/80 bg-transparent hover:scale-105'
              }`}
              title={
                recordingState === 'idle'
                  ? 'Start Recording (R)'
                  : recordingState === 'countdown'
                  ? 'Cancel Countdown (R)'
                  : 'Stop Recording (R)'
              }
            >
              {recordingState === 'recording' || recordingState === 'paused' ? (
                <Square className="h-4 w-4 fill-rose-500 text-rose-500" />
              ) : (
                <span className="h-8 w-8 rounded-full bg-rose-500 shadow-lg shadow-rose-500/40" />
              )}
            </button>

            {/* Mirror Camera */}
            <button
              type="button"
              onClick={() => setMirrorCamera((m) => !m)}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                mirrorCamera
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'bg-zinc-800/80 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
              title="Mirror camera horizontally"
            >
              <FlipHorizontal2 className="h-4 w-4" />
            </button>

            {/* Composition Grid */}
            <button
              type="button"
              onClick={cycleGrid}
              className={`flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs transition ${
                gridMode !== 'off'
                  ? 'bg-zinc-700 text-white'
                  : 'bg-zinc-800/80 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
              title="Cycle framing grid"
            >
              <Grid3X3 className="h-4 w-4" />
              <span className="hidden capitalize sm:inline">{gridMode}</span>
            </button>

            {/* Teleprompter quick toggle */}
            <button
              type="button"
              onClick={() =>
                updatePrompter({
                  enabled: !prompter.enabled,
                  playing: !prompter.enabled ? prompter.playing : false,
                })
              }
              className={`flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition ${
                prompter.enabled
                  ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                  : 'bg-zinc-800/80 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
              title="Toggle teleprompter overlay (T)"
            >
              <ScrollText className="h-4 w-4" />
              <span className="hidden sm:inline">Prompter</span>
            </button>
          </div>
        </main>

        {/* Right Studio Inspector Drawer */}
        {inspectorOpen && (
          <aside className="flex w-[320px] shrink-0 flex-col border-l border-zinc-800/80 bg-zinc-950 xl:w-[360px]">
            {/* Tab Bar */}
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
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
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

            {/* Tab Content */}
            <div className="min-h-0 flex-1 overflow-hidden">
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
                  onChangeAdjustments={(patch) =>
                    setAdjustments((prev) => ({ ...prev, ...patch }))
                  }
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
            </div>

            {/* Footer Shortcuts Hint */}
            <div className="flex shrink-0 items-center justify-between border-t border-zinc-800/80 px-3 py-2 text-[10px] text-zinc-500">
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="h-3 w-3" />
                <span>{codecInfo.label}</span>
              </div>
              <div className="flex items-center gap-1.5 font-mono-nums">
                <kbd className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-400">R</kbd>Rec
                <kbd className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-400">Space</kbd>Scroll
                <kbd className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-400">T</kbd>Text
              </div>
            </div>
          </aside>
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
    </div>
  );
}

export default App;
