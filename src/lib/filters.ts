import { ColorAdjustments, FilterPreset, FilterPresetId } from '../types/studio';

export const DEFAULT_ADJUSTMENTS: ColorAdjustments = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  vignette: 0,
};

/**
 * Modular color/filter presets inspired by GPU shader manifest pipelines.
 * Executed cleanly via Canvas 2D filter strings so recorded frames match the preview.
 */
export const FILTER_PRESETS: FilterPreset[] = [
  {
    id: 'neutral',
    name: 'Neutral',
    cssFilter: '',
    swatch: 'linear-gradient(135deg, #52525b, #a1a1aa)',
  },
  {
    id: 'cinema',
    name: 'Cinema',
    cssFilter: 'contrast(1.12) saturate(0.88) sepia(0.12) hue-rotate(-6deg)',
    swatch: 'linear-gradient(135deg, #0f172a, #d97706)',
    defaultAdjustments: { vignette: 0.25 },
  },
  {
    id: 'warm',
    name: 'Warm',
    cssFilter: 'sepia(0.22) saturate(1.18) brightness(1.03) hue-rotate(-4deg)',
    swatch: 'linear-gradient(135deg, #9a3412, #fbbf24)',
  },
  {
    id: 'cool',
    name: 'Cool',
    cssFilter: 'hue-rotate(12deg) saturate(0.95) contrast(1.06) brightness(1.02)',
    swatch: 'linear-gradient(135deg, #1e3a8a, #38bdf8)',
  },
  {
    id: 'crisp',
    name: 'Crisp',
    cssFilter: 'contrast(1.18) saturate(1.12) brightness(1.02)',
    swatch: 'linear-gradient(135deg, #27272a, #f4f4f5)',
  },
  {
    id: 'vintage',
    name: 'Vintage',
    cssFilter: 'sepia(0.38) contrast(0.92) brightness(1.04) saturate(0.82)',
    swatch: 'linear-gradient(135deg, #78350f, #d6d3d1)',
    defaultAdjustments: { vignette: 0.32 },
  },
  {
    id: 'noir',
    name: 'Noir',
    cssFilter: 'grayscale(1) contrast(1.28) brightness(0.98)',
    swatch: 'linear-gradient(135deg, #09090b, #d4d4d8)',
    defaultAdjustments: { vignette: 0.35 },
  },
  {
    id: 'vivid',
    name: 'Vivid',
    cssFilter: 'saturate(1.42) contrast(1.1) brightness(1.02)',
    swatch: 'linear-gradient(135deg, #db2777, #22d3ee)',
  },
];

export function buildCanvasFilter(
  presetId: FilterPresetId,
  adjustments: ColorAdjustments
): string {
  const preset = FILTER_PRESETS.find((p) => p.id === presetId);
  const parts: string[] = [
    `brightness(${adjustments.brightness.toFixed(2)})`,
    `contrast(${adjustments.contrast.toFixed(2)})`,
    `saturate(${adjustments.saturation.toFixed(2)})`,
  ];
  if (preset?.cssFilter) {
    parts.push(preset.cssFilter);
  }
  return parts.join(' ');
}
