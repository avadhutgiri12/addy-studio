import React from 'react';
import { RotateCcw } from 'lucide-react';
import { ColorAdjustments, FilterPresetId } from '../types/studio';
import { DEFAULT_ADJUSTMENTS, FILTER_PRESETS } from '../lib/filters';

interface FiltersPanelProps {
  activePreset: FilterPresetId;
  adjustments: ColorAdjustments;
  onSelectPreset: (presetId: FilterPresetId) => void;
  onChangeAdjustments: (patch: Partial<ColorAdjustments>) => void;
  onResetAll: () => void;
}

export const FiltersPanel: React.FC<FiltersPanelProps> = ({
  activePreset,
  adjustments,
  onSelectPreset,
  onChangeAdjustments,
  onResetAll,
}) => {
  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-4">
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Color Presets
          </h3>
          <span className="rounded bg-zinc-800/80 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
            Baked into take
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {FILTER_PRESETS.map((preset) => {
            const active = preset.id === activePreset;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`group flex items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                  active
                    ? 'border-rose-500/60 bg-rose-500/10 text-white'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900'
                }`}
              >
                <span
                  className="h-8 w-8 shrink-0 rounded-lg border border-white/15 shadow-inner transition group-hover:scale-105"
                  style={{ background: preset.swatch }}
                />
                <span className="text-xs font-medium">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Adjustments
          </h3>
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>

        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-400">Brightness</span>
              <span className="font-mono-nums text-zinc-200">
                {Math.round(adjustments.brightness * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.02}
              value={adjustments.brightness}
              onChange={(e) => onChangeAdjustments({ brightness: Number(e.target.value) })}
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-400">Contrast</span>
              <span className="font-mono-nums text-zinc-200">
                {Math.round(adjustments.contrast * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.6}
              step={0.02}
              value={adjustments.contrast}
              onChange={(e) => onChangeAdjustments({ contrast: Number(e.target.value) })}
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-400">Saturation</span>
              <span className="font-mono-nums text-zinc-200">
                {Math.round(adjustments.saturation * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.02}
              value={adjustments.saturation}
              onChange={(e) => onChangeAdjustments({ saturation: Number(e.target.value) })}
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-400">Vignette</span>
              <span className="font-mono-nums text-zinc-200">
                {Math.round(adjustments.vignette * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.02}
              value={adjustments.vignette}
              onChange={(e) => onChangeAdjustments({ vignette: Number(e.target.value) })}
              className="studio-slider"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onChangeAdjustments(DEFAULT_ADJUSTMENTS)}
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950/70 py-1.5 text-[11px] font-medium text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
        >
          Reset Sliders Only
        </button>
      </section>

      <p className="text-[11px] leading-relaxed text-zinc-500">
        Inspired by modular shader pipelines, these presets run on the live compositor canvas so
        your exported 1080p 30fps video matches your viewfinder exactly—without burning in the
        teleprompter script.
      </p>
    </div>
  );
};
