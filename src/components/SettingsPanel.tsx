import React, { useState } from "react";
import { Loader2, Volume2, RotateCcw, Sparkles } from "lucide-react";
import { ACCENT_PRESETS, type LayoutMode, type SpiderSettings } from "../types/spider";
import { spiderAudio } from "../services/voiceEngine";

interface SettingsPanelProps {
  settings: SpiderSettings;
  geminiConfigured: boolean | null;
  onUpdate: (patch: Partial<SpiderSettings>) => void;
  onOpenWizard: () => void;
  onClearData: () => void;
}

const VOICES: Array<{ id: SpiderSettings["voice"]; label: string; tone: string }> = [
  { id: "Charon", label: "Charon", tone: "Calm, deep, composed" },
  { id: "Fenrir", label: "Fenrir", tone: "Direct, confident, resonant" },
  { id: "Puck", label: "Puck", tone: "Warm, upbeat, conversational" },
  { id: "Kore", label: "Kore", tone: "Clear, crisp, articulate" },
  { id: "Zephyr", label: "Zephyr", tone: "Smooth, steady, natural" },
];

const LAYOUTS: Array<{ id: LayoutMode; label: string }> = [
  { id: "full", label: "Full HUD" },
  { id: "compact", label: "Compact" },
  { id: "floating", label: "Floating Reactor" },
  { id: "chat-only", label: "Chat Only" },
  { id: "voice-only", label: "Voice Only" },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  geminiConfigured,
  onUpdate,
  onOpenWizard,
  onClearData,
}) => {
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const accentHex = ACCENT_PRESETS.find((a) => a.id === settings.accentId)?.hex ?? "#E62429";

  const handleTestVoice = async () => {
    setTestingVoice(true);
    setVoiceFeedback(null);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `SPIDER V10 voice online using ${settings.voice}. Ready to assist you.`,
          voice: settings.voice,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Voice test failed.");
      await spiderAudio.playWavBase64(data.audioBase64, {
        volume: settings.volume,
        speed: settings.speechSpeed,
      });
      setVoiceFeedback(`Played sample with ${settings.voice}.`);
    } catch (err) {
      setVoiceFeedback(err instanceof Error ? err.message : "Could not play neural voice sample.");
    } finally {
      setTestingVoice(false);
    }
  };

  return (
    <div className="spider-fade-in flex h-full flex-col gap-6 overflow-y-auto spider-scrollbar p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
            Settings & Control Center
          </h2>
          <p className="mt-1 text-sm text-[#8E95A4]">
            Configure AI intelligence, neural voice, wake-word sensitivity, layout, and privacy permissions.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenWizard}
          className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14171F] px-3.5 py-2 text-xs font-medium text-white hover:border-white/25 whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5" style={{ color: accentHex }} />
          Launch Setup Wizard
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* AI Provider */}
        <section className="spider-panel space-y-4 rounded-xl p-5">
          <div>
            <h3 className="font-display text-base font-semibold text-white">AI Intelligence</h3>
            <p className="text-xs text-[#8E95A4]">
              Backend connection:{" "}
              <span className={geminiConfigured ? "text-emerald-400" : "text-amber-400"}>
                {geminiConfigured === null
                  ? "Checking..."
                  : geminiConfigured
                    ? "Gemini Connected"
                    : "Key Not Configured"}
              </span>
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="model-select" className="text-xs text-[#C7CCD6]">
              Primary Model
            </label>
            <select
              id="model-select"
              value={settings.model}
              onChange={(e) => onUpdate({ model: e.target.value as SpiderSettings["model"] })}
              className="w-full rounded-lg border border-white/12 bg-[#08090C] px-3 py-2 text-xs text-white focus:outline-none"
            >
              <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite — Fast Default (1–3s replies)</option>
              <option value="gemini-helium">Gemini Helium — Deeper reasoning (slower)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="thinking-select" className="text-xs text-[#C7CCD6]">
              Reasoning Depth
            </label>
            <select
              id="thinking-select"
              value={settings.thinkingLevel}
              onChange={(e) =>
                onUpdate({ thinkingLevel: e.target.value as SpiderSettings["thinkingLevel"] })
              }
              className="w-full rounded-lg border border-white/12 bg-[#08090C] px-3 py-2 text-xs text-white focus:outline-none"
            >
              <option value="minimal">Minimal (Fastest)</option>
              <option value="low">Low</option>
              <option value="medium">Medium (Balanced)</option>
              <option value="high">High (Deeper Reasoning)</option>
            </select>
          </div>

          <label className="flex items-center justify-between text-xs text-[#D4D8E0]">
            <span>Enable Google Search grounding in chat</span>
            <input
              type="checkbox"
              checked={settings.enableWebSearch}
              onChange={(e) => onUpdate({ enableWebSearch: e.target.checked })}
              className="h-4 w-4 accent-[#E62429]"
            />
          </label>
        </section>

        {/* Neural Voice & Wake Word */}
        <section className="spider-panel space-y-4 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">Neural Voice System</h3>
            <button
              type="button"
              onClick={handleTestVoice}
              disabled={testingVoice}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#14171F] px-2.5 py-1 text-xs text-white hover:border-white/30"
            >
              {testingVoice ? <Loader2 className="h-3 w-3 animate-spin" /> : <Volume2 className="h-3 w-3" />}
              Test Voice
            </button>
          </div>
          {voiceFeedback && <p className="text-xs text-[#9AA1B0]">{voiceFeedback}</p>}

          <div className="space-y-1.5">
            <label htmlFor="voice-select" className="text-xs text-[#C7CCD6]">
              Voice Identity
            </label>
            <select
              id="voice-select"
              value={settings.voice}
              onChange={(e) => onUpdate({ voice: e.target.value as SpiderSettings["voice"] })}
              className="w-full rounded-lg border border-white/12 bg-[#08090C] px-3 py-2 text-xs text-white focus:outline-none"
            >
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} — {v.tone}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs text-[#C7CCD6]">
                <span>Speed</span>
                <span className="tabular-nums">{settings.speechSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.8"
                max="1.35"
                step="0.05"
                value={settings.speechSpeed}
                onChange={(e) => onUpdate({ speechSpeed: Number(e.target.value) })}
                className="mt-1 w-full accent-[#E62429]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-[#C7CCD6]">
                <span>Volume</span>
                <span className="tabular-nums">{Math.round(settings.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  spiderAudio.setVolume(v);
                  onUpdate({ volume: v });
                }}
                className="mt-1 w-full accent-[#E62429]"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-white/8 pt-3">
            <label className="flex items-center justify-between text-xs text-[#D4D8E0]">
              <span>Speak AI replies aloud automatically</span>
              <input
                type="checkbox"
                checked={settings.autoSpeak}
                onChange={(e) => onUpdate({ autoSpeak: e.target.checked })}
                className="h-4 w-4 accent-[#E62429]"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-[#D4D8E0]">
              <span>Enable offline wake-word listener</span>
              <input
                type="checkbox"
                checked={settings.wakeWordEnabled}
                onChange={(e) => onUpdate({ wakeWordEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#E62429]"
              />
            </label>
            <div className="space-y-1">
              <label htmlFor="wake-phrase" className="text-xs text-[#8E95A4]">
                Wake Phrase
              </label>
              <input
                id="wake-phrase"
                type="text"
                value={settings.wakePhrase}
                onChange={(e) => onUpdate({ wakePhrase: e.target.value })}
                className="w-full rounded-lg border border-white/12 bg-[#08090C] px-3 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* Interface & Reactor Customization */}
        <section className="spider-panel space-y-4 rounded-xl p-5">
          <h3 className="font-display text-base font-semibold text-white">HUD & Reactor</h3>

          <div>
            <p className="mb-2 text-xs text-[#C7CCD6]">Layout Mode</p>
            <div className="flex flex-wrap gap-1.5">
              {LAYOUTS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onUpdate({ layoutMode: l.id })}
                  className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                    settings.layoutMode === l.id
                      ? "border-white/30 bg-white/12 text-white"
                      : "border-white/10 bg-[#08090C] text-[#8E95A4] hover:text-white"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs text-[#C7CCD6]">Accent Color</p>
            <div className="flex flex-wrap gap-2">
              {ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onUpdate({ accentId: preset.id })}
                  className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                    settings.accentId === preset.id
                      ? "border-white/35 bg-white/10 text-white"
                      : "border-white/10 bg-[#08090C] text-[#9AA1B0]"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: preset.hex }}
                  />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs text-[#C7CCD6]">
                <span>Reactor Size</span>
                <span className="tabular-nums">{Math.round(settings.reactorScale * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.65"
                max="1.3"
                step="0.05"
                value={settings.reactorScale}
                onChange={(e) => onUpdate({ reactorScale: Number(e.target.value) })}
                className="mt-1 w-full accent-[#E62429]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-[#C7CCD6]">
                <span>Animation Intensity</span>
                <span className="tabular-nums">{settings.animationIntensity.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.25"
                max="1.5"
                step="0.05"
                value={settings.animationIntensity}
                onChange={(e) => onUpdate({ animationIntensity: Number(e.target.value) })}
                className="mt-1 w-full accent-[#E62429]"
              />
            </div>
          </div>
        </section>

        {/* Privacy, Bridges & Security */}
        <section className="spider-panel space-y-4 rounded-xl p-5">
          <h3 className="font-display text-base font-semibold text-white">Privacy, Bridges & Storage</h3>

          <div className="space-y-2.5">
            <label className="flex items-center justify-between text-xs text-[#D4D8E0]">
              <span>Allow persistent memory context</span>
              <input
                type="checkbox"
                checked={settings.memoryEnabled}
                onChange={(e) => onUpdate({ memoryEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#E62429]"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-[#D4D8E0]">
              <span>Allow online web research tools</span>
              <input
                type="checkbox"
                checked={settings.allowInternetAccess}
                onChange={(e) => onUpdate({ allowInternetAccess: e.target.checked })}
                className="h-4 w-4 accent-[#E62429]"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-[#D4D8E0]">
              <span>Require confirmation before destructive actions</span>
              <input
                type="checkbox"
                checked={settings.requireDestructiveConfirm}
                onChange={(e) => onUpdate({ requireDestructiveConfirm: e.target.checked })}
                className="h-4 w-4 accent-[#E62429]"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-[#D4D8E0]">
              <span>Permit Windows companion bridge</span>
              <input
                type="checkbox"
                checked={settings.allowDesktopAutomation}
                onChange={(e) => onUpdate({ allowDesktopAutomation: e.target.checked })}
                className="h-4 w-4 accent-[#E62429]"
              />
            </label>
          </div>

          <div className="grid gap-2 border-t border-white/8 pt-3 sm:grid-cols-2">
            <div>
              <label htmlFor="blender-url" className="text-xs text-[#8E95A4]">
                Blender Bridge URL
              </label>
              <input
                id="blender-url"
                type="text"
                value={settings.blenderBridgeUrl}
                onChange={(e) => onUpdate({ blenderBridgeUrl: e.target.value })}
                className="mt-1 w-full rounded border border-white/12 bg-[#08090C] px-2.5 py-1.5 font-mono text-xs text-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="win-url" className="text-xs text-[#8E95A4]">
                Windows Agent URL
              </label>
              <input
                id="win-url"
                type="text"
                value={settings.windowsAgentUrl}
                onChange={(e) => onUpdate({ windowsAgentUrl: e.target.value })}
                className="mt-1 w-full rounded border border-white/12 bg-[#08090C] px-2.5 py-1.5 font-mono text-xs text-white focus:outline-none"
              />
            </div>
          </div>

          <div className="border-t border-white/8 pt-3">
            {confirmClear ? (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-red-400">Clear all local history & memories?</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded border border-white/15 px-2.5 py-1 text-[#C7CCD6]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearData();
                      setConfirmClear(false);
                    }}
                    className="rounded bg-red-600 px-2.5 py-1 font-medium text-white"
                  >
                    Confirm Reset
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 text-xs text-[#8E95A4] hover:text-red-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Local Data
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
