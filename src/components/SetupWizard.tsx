import React, { useState } from "react";
import { Check, Mic, Shield, Volume2, X } from "lucide-react";
import type { SpiderSettings } from "../types/spider";
import { spiderAudio } from "../services/voiceEngine";

interface SetupWizardProps {
  settings: SpiderSettings;
  accentHex: string;
  onUpdate: (patch: Partial<SpiderSettings>) => void;
  onClose: () => void;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({
  settings,
  accentHex,
  onUpdate,
  onClose,
}) => {
  const [step, setStep] = useState(0);
  const [micState, setMicState] = useState<"idle" | "granted" | "denied">("idle");

  const testMic = async () => {
    const ok = await spiderAudio.enableMic();
    setMicState(ok ? "granted" : "denied");
    if (ok) {
      spiderAudio.playActivationChime(settings.volume);
    }
  };

  const steps = ["Voice & Mic", "AI Brain", "Permissions"];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="spider-panel-elevated w-full max-w-lg rounded-2xl p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              SPIDER V10 Setup Wizard
            </h2>
            <p className="mt-1 text-xs text-[#8E95A4]">
              Step {step + 1} of {steps.length} · {steps[step]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8E95A4] hover:text-white"
            aria-label="Close setup wizard"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="my-6 space-y-4">
          {step === 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#08090C] p-4">
                <div className="flex items-center gap-3">
                  <Mic className="h-5 w-5" style={{ color: accentHex }} />
                  <div>
                    <p className="text-sm font-medium text-white">Microphone Access</p>
                    <p className="text-xs text-[#8E95A4]">
                      {micState === "granted"
                        ? "Microphone verified and ready."
                        : micState === "denied"
                          ? "Access blocked. Check browser mic permissions."
                          : "Enable for voice conversation and wake-word detection."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={testMic}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                  style={{ backgroundColor: micState === "granted" ? "#16A34A" : accentHex }}
                >
                  {micState === "granted" ? "Verified" : "Allow Mic"}
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-[#C7CCD6]">Neural Voice Identity</label>
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-[#8E95A4]" />
                  <select
                    value={settings.voice}
                    onChange={(e) => onUpdate({ voice: e.target.value as SpiderSettings["voice"] })}
                    className="flex-1 rounded-lg border border-white/12 bg-[#08090C] px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="Charon">Charon — Calm, deep, composed</option>
                    <option value="Fenrir">Fenrir — Direct, confident</option>
                    <option value="Puck">Puck — Warm, upbeat</option>
                    <option value="Kore">Kore — Clear, articulate</option>
                    <option value="Zephyr">Zephyr — Smooth, steady</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between text-xs text-[#D4D8E0]">
                <span>Enable offline wake phrase (&ldquo;{settings.wakePhrase}&rdquo;)</span>
                <input
                  type="checkbox"
                  checked={settings.wakeWordEnabled}
                  onChange={(e) => onUpdate({ wakeWordEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#E62429]"
                />
              </label>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-[#C7CCD6]">Primary AI Model</label>
                <select
                  value={settings.model}
                  onChange={(e) => onUpdate({ model: e.target.value as SpiderSettings["model"] })}
                  className="w-full rounded-lg border border-white/12 bg-[#08090C] px-3 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="gemini-helium">Gemini Helium (Recommended)</option>
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Fastest)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#C7CCD6]">Default Launch Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  {(["chat", "builder"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdate({ startOnLaunchMode: m })}
                      className={`rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                        settings.startOnLaunchMode === m
                          ? "border-white/35 bg-white/10 text-white"
                          : "border-white/10 bg-[#08090C] text-[#9AA1B0]"
                      }`}
                    >
                      <p className="font-medium text-white">
                        {m === "chat" ? "AI Chat Mode" : "Builder Mode"}
                      </p>
                      <p className="mt-0.5 text-[#8E95A4]">
                        {m === "chat" ? "Voice, coding & research" : "Blender 3D & scripts"}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-[#C7CCD6]">
                <Shield className="h-4 w-4" style={{ color: accentHex }} />
                <span>Explicit Privacy & Control Defaults</span>
              </div>
              <label className="flex items-center justify-between rounded-lg border border-white/8 bg-[#08090C] px-3.5 py-2.5 text-xs text-[#D4D8E0]">
                <span>Enable persistent memory context</span>
                <input
                  type="checkbox"
                  checked={settings.memoryEnabled}
                  onChange={(e) => onUpdate({ memoryEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#E62429]"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-white/8 bg-[#08090C] px-3.5 py-2.5 text-xs text-[#D4D8E0]">
                <span>Allow live Google Search grounding</span>
                <input
                  type="checkbox"
                  checked={settings.enableWebSearch}
                  onChange={(e) => onUpdate({ enableWebSearch: e.target.checked })}
                  className="h-4 w-4 accent-[#E62429]"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-white/8 bg-[#08090C] px-3.5 py-2.5 text-xs text-[#D4D8E0]">
                <span>Require approval before destructive actions</span>
                <input
                  type="checkbox"
                  checked={settings.requireDestructiveConfirm}
                  onChange={(e) => onUpdate({ requireDestructiveConfirm: e.target.checked })}
                  className="h-4 w-4 accent-[#E62429]"
                />
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => (step > 0 ? setStep(step - 1) : onClose())}
            className="rounded-lg border border-white/12 px-4 py-2 text-xs text-[#C7CCD6] hover:text-white"
          >
            {step > 0 ? "Back" : "Skip"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (step < steps.length - 1) {
                setStep(step + 1);
              } else {
                onUpdate({ setupComplete: true });
                onClose();
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: accentHex }}
          >
            {step === steps.length - 1 && <Check className="h-3.5 w-3.5" />}
            {step === steps.length - 1 ? "Finish Setup" : "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
};
