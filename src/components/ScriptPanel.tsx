import React from 'react';
import {
  Plus,
  Trash2,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Play,
  Pause,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
} from 'lucide-react';
import { PrompterRotationMode, ScriptItem, TeleprompterSettings } from '../types/studio';
import { countWords, estimateReadTimeSec, formatDuration } from '../lib/scripts';

interface ScriptPanelProps {
  scripts: ScriptItem[];
  activeScriptId: string;
  settings: TeleprompterSettings;
  onSelectScript: (id: string) => void;
  onCreateScript: () => void;
  onDeleteScript: (id: string) => void;
  onUpdateScript: (id: string, patch: Partial<Pick<ScriptItem, 'title' | 'content'>>) => void;
  onUpdateSettings: (patch: Partial<TeleprompterSettings>) => void;
  onResetScroll: () => void;
}

export const ScriptPanel: React.FC<ScriptPanelProps> = ({
  scripts,
  activeScriptId,
  settings,
  onSelectScript,
  onCreateScript,
  onDeleteScript,
  onUpdateScript,
  onUpdateSettings,
  onResetScroll,
}) => {
  const activeScript = scripts.find((s) => s.id === activeScriptId) ?? scripts[0];
  const words = countWords(activeScript?.content ?? '');
  const readTimeSec = estimateReadTimeSec(words, settings.speedPxPerSec, settings.fontSizePx);

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Scripts
          </h3>
          <button
            type="button"
            onClick={onCreateScript}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            <Plus className="h-3 w-3" />
            New
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {scripts.map((script) => {
            const active = script.id === activeScript?.id;
            return (
              <button
                key={script.id}
                type="button"
                onClick={() => onSelectScript(script.id)}
                className={`max-w-[170px] truncate rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                    : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                {script.title || 'Untitled Script'}
              </button>
            );
          })}
        </div>
      </section>

      {activeScript && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={activeScript.title}
              onChange={(e) => onUpdateScript(activeScript.id, { title: e.target.value })}
              placeholder="Script title..."
              className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-100 placeholder-zinc-500 outline-none focus:border-rose-500/50"
            />
            {scripts.length > 1 && (
              <button
                type="button"
                onClick={() => onDeleteScript(activeScript.id)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:border-rose-500/40 hover:text-rose-400"
                title="Delete script"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <textarea
            value={activeScript.content}
            onChange={(e) => onUpdateScript(activeScript.id, { content: e.target.value })}
            placeholder="Paste or type your talking script here..."
            rows={7}
            className="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 text-sm leading-relaxed text-zinc-100 placeholder-zinc-500 outline-none focus:border-rose-500/50"
          />

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="font-mono-nums">
              {words} {words === 1 ? 'word' : 'words'}
            </span>
            <span className="font-mono-nums">Est. read ~{formatDuration(readTimeSec)}</span>
          </div>
        </section>
      )}

      <section className="space-y-4 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Teleprompter
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateSettings({ playing: !settings.playing })}
              disabled={!settings.enabled}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-rose-500 px-2.5 text-[11px] font-semibold text-white transition hover:bg-rose-400 disabled:opacity-40"
            >
              {settings.playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {settings.playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  enabled: !settings.enabled,
                  playing: !settings.enabled ? settings.playing : false,
                })
              }
              className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition ${
                settings.enabled
                  ? 'border-zinc-700 bg-zinc-800 text-zinc-100'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400'
              }`}
              title="Toggle teleprompter overlay (T)"
            >
              {settings.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-400">Scroll Speed</span>
              <span className="font-mono-nums text-zinc-200">{settings.speedPxPerSec} px/s</span>
            </div>
            <input
              type="range"
              min={15}
              max={160}
              step={1}
              value={settings.speedPxPerSec}
              onChange={(e) => onUpdateSettings({ speedPxPerSec: Number(e.target.value) })}
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-400">Font Size</span>
              <span className="font-mono-nums text-zinc-200">{settings.fontSizePx} px</span>
            </div>
            <input
              type="range"
              min={18}
              max={56}
              step={1}
              value={settings.fontSizePx}
              onChange={(e) => onUpdateSettings({ fontSizePx: Number(e.target.value) })}
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-400">Overlay Opacity</span>
              <span className="font-mono-nums text-zinc-200">
                {Math.round(settings.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.15}
              max={0.95}
              step={0.05}
              value={settings.opacity}
              onChange={(e) => onUpdateSettings({ opacity: Number(e.target.value) })}
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-400">Box Width</span>
              <span className="font-mono-nums text-zinc-200">{settings.widthPercent}%</span>
            </div>
            <input
              type="range"
              min={45}
              max={96}
              step={5}
              value={settings.widthPercent}
              onChange={(e) => onUpdateSettings({ widthPercent: Number(e.target.value) })}
              className="studio-slider"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="flex items-center gap-1 rounded-lg bg-zinc-950/80 p-1">
            {[
              { id: 'top' as const, icon: AlignStartHorizontal, title: 'Top (near lens)' },
              { id: 'center' as const, icon: AlignCenterHorizontal, title: 'Center' },
              { id: 'bottom' as const, icon: AlignEndHorizontal, title: 'Bottom' },
            ].map((item) => {
              const Icon = item.icon;
              const active = settings.verticalAlign === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdateSettings({ verticalAlign: item.id })}
                  className={`flex h-7 flex-1 items-center justify-center rounded-md transition ${
                    active ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                  title={item.title}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-zinc-950/80 p-1">
            <button
              type="button"
              onClick={() => onUpdateSettings({ mirrorX: !settings.mirrorX })}
              className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-md text-[10px] font-medium transition ${
                settings.mirrorX
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Mirror Horizontally"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              X
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ mirrorY: !settings.mirrorY })}
              className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-md text-[10px] font-medium transition ${
                settings.mirrorY
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Mirror Vertically"
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
              Y
            </button>
          </div>
        </div>

        <div className="space-y-2 border-t border-zinc-800/80 pt-3 text-xs">
          <div className="space-y-1.5 pb-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400">Teleprompter Orientation</span>
              <span className="font-mono-nums text-[#69D8D4]">
                {settings.rotationMode === 'auto' ? 'Auto' : `${settings.rotationMode}°`}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 rounded-lg bg-zinc-950/80 p-1">
              {(['auto', 0, 90, -90, 180] as PrompterRotationMode[]).map((mode) => {
                const active = settings.rotationMode === mode;
                return (
                  <button
                    key={String(mode)}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        rotationMode: mode,
                        autoRotate: mode === 'auto',
                      })
                    }
                    className={`rounded-md py-1 font-mono-nums text-[10px] font-medium transition ${
                      active
                        ? 'bg-[#69D8D4]/25 text-[#69D8D4]'
                        : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    {mode === 'auto' ? 'Auto' : `${mode}°`}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between text-zinc-300">
            <span>Reading guide bar</span>
            <input
              type="checkbox"
              checked={settings.showGuideBar}
              onChange={(e) => onUpdateSettings({ showGuideBar: e.target.checked })}
              className="h-4 w-4 accent-rose-500"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-zinc-300">
            <span>Auto-start on record</span>
            <input
              type="checkbox"
              checked={settings.autoStartOnRecord}
              onChange={(e) => onUpdateSettings({ autoStartOnRecord: e.target.checked })}
              className="h-4 w-4 accent-rose-500"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-zinc-300">
            <span>Reset to top on record</span>
            <input
              type="checkbox"
              checked={settings.autoResetOnRecord}
              onChange={(e) => onUpdateSettings({ autoResetOnRecord: e.target.checked })}
              className="h-4 w-4 accent-rose-500"
            />
          </label>
          <button
            type="button"
            onClick={onResetScroll}
            className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950/70 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
          >
            Jump to Top
          </button>
        </div>
      </section>
    </div>
  );
};
