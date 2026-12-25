import React, { useRef, useState } from "react";
import { GripHorizontal, Maximize2, Mic, MicOff, Square } from "lucide-react";
import type { ReactorState } from "../types/spider";
import { SpiderReactor3D } from "./SpiderReactor3D";

interface FloatingReactorProps {
  state: ReactorState;
  accentHex: string;
  micActive: boolean;
  animationIntensity: number;
  onToggleMic: () => void;
  onStopSpeaking: () => void;
  onDockBack: () => void;
}

export const FloatingReactor: React.FC<FloatingReactorProps> = ({
  state,
  accentHex,
  micActive,
  animationIntensity,
  onToggleMic,
  onStopSpeaking,
  onDockBack,
}) => {
  const [pos, setPos] = useState({ x: Math.max(24, window.innerWidth - 290), y: Math.max(80, window.innerHeight - 330) });
  const [size, setSize] = useState(210);
  const dragRef = useRef<{ dx: number; dy: number; dragging: boolean }>({ dx: 0, dy: 0, dragging: false });

  const onPointerDown = (e: React.PointerEvent) => {
    dragRef.current = {
      dx: e.clientX - pos.x,
      dy: e.clientY - pos.y,
      dragging: true,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.dragging) return;
    const nextX = Math.max(8, Math.min(window.innerWidth - size - 40, e.clientX - dragRef.current.dx));
    const nextY = Math.max(8, Math.min(window.innerHeight - size - 90, e.clientY - dragRef.current.dy));
    setPos({ x: nextX, y: nextY });
  };

  const onPointerUp = () => {
    dragRef.current.dragging = false;
  };

  return (
    <div
      className="fixed z-40 rounded-2xl border border-white/15 bg-[#090B0F]/95 shadow-2xl"
      style={{ left: pos.x, top: pos.y, width: size + 24 }}
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="flex cursor-grab items-center justify-between border-b border-white/10 px-3 py-1.5 active:cursor-grabbing"
      >
        <div className="flex items-center gap-1.5 text-xs text-[#C7CCD6]">
          <GripHorizontal className="h-3.5 w-3.5 text-[#5D6472]" />
          <span className="font-display tracking-wide capitalize">{state}</span>
        </div>
        <button
          type="button"
          onClick={onDockBack}
          className="text-[#8E95A4] hover:text-white"
          title="Return to Full HUD"
          aria-label="Dock reactor back to HUD"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex items-center justify-center p-2">
        <SpiderReactor3D
          state={state}
          accentHex={accentHex}
          size={size}
          animationIntensity={animationIntensity}
          onClick={onToggleMic}
        />
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-2">
        <button
          type="button"
          onClick={onToggleMic}
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-white"
          style={{ backgroundColor: micActive ? accentHex : "rgba(255,255,255,0.08)" }}
        >
          {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
          {micActive ? "Listening" : "Listen"}
        </button>
        {state === "speaking" && (
          <button
            type="button"
            onClick={onStopSpeaking}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-xs text-white"
          >
            <Square className="h-3 w-3" />
            Stop
          </button>
        )}
        <input
          type="range"
          min="150"
          max="300"
          step="10"
          value={size}
          onChange={(e) => setSize(Number(e.target.value))}
          className="w-16 accent-[#E62429]"
          aria-label="Resize floating reactor"
        />
      </div>
    </div>
  );
};
