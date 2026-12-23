import React from 'react';
import { GridOverlayMode } from '../types/studio';

interface GridOverlayProps {
  mode: GridOverlayMode;
}

export const GridOverlay: React.FC<GridOverlayProps> = ({ mode }) => {
  if (mode === 'off') return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {mode === 'thirds' && (
        <>
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
        </>
      )}

      {mode === 'cross' && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="h-8 w-px bg-white/45" />
          <div className="absolute left-1/2 top-1/2 h-px w-8 -translate-x-1/2 -translate-y-1/2 bg-white/45" />
        </div>
      )}

      {mode === 'safe' && (
        <>
          <div className="absolute inset-[10%] rounded-lg border border-dashed border-white/30" />
          <div className="absolute inset-[16%] rounded border border-white/20" />
          <span className="absolute bottom-[11%] right-[11%] rounded bg-black/40 px-1.5 py-0.5 font-mono-nums text-[9px] uppercase tracking-wider text-white/60">
            Action Safe
          </span>
        </>
      )}
    </div>
  );
};
