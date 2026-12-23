export type AspectRatioMode = '16:9' | '9:16';

export type CameraFacing = 'user' | 'environment';

export type PhoneOrientation = 'portrait' | 'landscape';

export interface RecordingProfile {
  mode: AspectRatioMode;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  fps: number;
  description: string;
}

export const RECORDING_PROFILES: Record<AspectRatioMode, RecordingProfile> = {
  '16:9': {
    mode: '16:9',
    label: 'Landscape 16:9',
    shortLabel: '16:9',
    width: 1920,
    height: 1080,
    fps: 30,
    description: '1920 × 1080 • 30 fps',
  },
  '9:16': {
    mode: '9:16',
    label: 'Vertical 9:16',
    shortLabel: '9:16',
    width: 1080,
    height: 1920,
    fps: 30,
    description: '1080 × 1920 • 30 fps',
  },
};

export type GridOverlayMode = 'off' | 'thirds' | 'cross' | 'safe';

export type FilterPresetId =
  | 'neutral'
  | 'cinema'
  | 'warm'
  | 'cool'
  | 'crisp'
  | 'vintage'
  | 'noir'
  | 'vivid';

export interface ColorAdjustments {
  brightness: number; // 0.5 - 1.5 (1 = normal)
  contrast: number;   // 0.5 - 1.6 (1 = normal)
  saturation: number; // 0 - 2.0 (1 = normal)
  vignette: number;   // 0 - 0.8 (0 = off)
}

export interface FilterPreset {
  id: FilterPresetId;
  name: string;
  cssFilter: string;
  swatch: string;
  defaultAdjustments?: Partial<ColorAdjustments>;
}

export interface ScriptItem {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

export type PrompterRotationMode = 'auto' | 0 | 90 | -90 | 180;

export interface TeleprompterSettings {
  enabled: boolean;
  playing: boolean;
  speedPxPerSec: number; // 15 - 160 px/sec
  fontSizePx: number;    // 18 - 56 px
  opacity: number;       // 0.15 - 0.95
  widthPercent: number;  // 45 - 96 %
  verticalAlign: 'top' | 'center' | 'bottom';
  mirrorX: boolean;
  mirrorY: boolean;
  showGuideBar: boolean;
  autoStartOnRecord: boolean;
  autoResetOnRecord: boolean;
  autoRotate: boolean;   // adapt orientation to mobile phone position
  rotationMode: PrompterRotationMode; // explicit or auto CSS rotation (deg)
}

export type RecordingState = 'idle' | 'countdown' | 'recording' | 'paused';

export interface RecordedClip {
  id: string;
  title: string;
  url: string;
  blob: Blob;
  mimeType: string;
  extension: string;
  aspectRatio: AspectRatioMode;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  sizeBytes: number;
  createdAt: number;
  nativeDirect: boolean;
}

export type InspectorTab = 'script' | 'filters' | 'clips';
