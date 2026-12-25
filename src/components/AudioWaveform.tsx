import React, { useEffect, useRef } from "react";
import type { ReactorState } from "../types/spider";
import { spiderAudio } from "../services/voiceEngine";

interface AudioWaveformProps {
  state: ReactorState;
  accentHex: string;
  barCount?: number;
  height?: number;
}

export const AudioWaveform: React.FC<AudioWaveformProps> = ({
  state,
  accentHex,
  barCount = 40,
  height = 40,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const accentRef = useRef(accentHex);

  stateRef.current = state;
  accentRef.current = accentHex;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const smoothed = new Array<number>(barCount).fill(0.06);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const bars = spiderAudio.getFrequencyBars(barCount);
      const activeState = stateRef.current;
      const now = performance.now() * 0.004;
      const gap = 3;
      const barWidth = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        let target = bars[i] ?? 0;
        const centerDist = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
        const envelope = 1 - centerDist * 0.55;

        if (activeState === "thinking") {
          target = Math.max(target, (Math.sin(now * 2.4 - i * 0.38) * 0.5 + 0.5) * 0.65 * envelope);
        } else if (activeState === "executing") {
          target = Math.max(target, (Math.cos(now * 3.0 + i * 0.45) * 0.5 + 0.5) * 0.55 * envelope);
        } else if (activeState === "sleeping" || activeState === "offline") {
          target = 0.06 + (Math.sin(now * 0.4 + i * 0.2) * 0.5 + 0.5) * 0.05;
        } else {
          target = Math.max(0.07, target * 1.15);
        }

        smoothed[i] = smoothed[i] + (target - smoothed[i]) * 0.24;
        const barH = Math.max(3, smoothed[i] * (h - 6));
        const x = i * (barWidth + gap);
        const y = (h - barH) / 2;

        ctx.fillStyle =
          activeState === "offline"
            ? "rgba(148, 163, 184, 0.45)"
            : activeState === "sleeping"
              ? "rgba(255, 255, 255, 0.18)"
              : activeState === "executing"
                ? "#F59E0B"
                : activeState === "error"
                  ? "#EF4444"
                  : accentRef.current;
        ctx.globalAlpha = 0.35 + smoothed[i] * 0.65;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [barCount]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={height}
      className="block w-full"
      style={{ height }}
      aria-label="Live audio waveform"
    />
  );
};
