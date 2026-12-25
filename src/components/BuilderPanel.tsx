import React, { useState } from "react";
import {
  Box,
  Check,
  Copy,
  Download,
  Loader2,
  Play,
  PlugZap,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import type { BuilderProject, ReactorState, SpiderSettings } from "../types/spider";

interface BuilderPanelProps {
  settings: SpiderSettings;
  projects: BuilderProject[];
  online: boolean;
  onSaveProject: (project: BuilderProject) => void;
  onDeleteProject: (id: string) => void;
  onReactorState: (state: ReactorState) => void;
  accentHex: string;
}

const EXAMPLE_PROMPTS = [
  "Create a 3D animated robot with articulated torso, glowing visor, and a 60-frame idle wave animation.",
  "Build a sleek cyberpunk desk setup with dual monitors, key light, soft rim lighting, and dark concrete floor.",
  "Generate a procedural metallic arc reactor core with concentric rotating rings and subtle emissive red glow.",
  "Set up a clean studio product turntable scene with 3-point area lighting and a slow 360-degree camera orbit.",
];

export const BuilderPanel: React.FC<BuilderPanelProps> = ({
  settings,
  projects,
  online,
  onSaveProject,
  onDeleteProject,
  onReactorState,
  accentHex,
}) => {
  const [prompt, setPrompt] = useState("");
  const [blenderVersion, setBlenderVersion] = useState(settings.blenderVersion);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(projects[0]?.id ?? null);
  const [copied, setCopied] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<"idle" | "checking" | "connected" | "offline">("idle");
  const [bridgeMessage, setBridgeMessage] = useState<string>(
    "Not connected. Run spider_blender_bridge.py inside Blender to enable live execution."
  );

  const activeProject = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!prompt.trim() || loading) return;
    if (!online) {
      setError("You are offline. Connect to the internet to generate new Blender scripts with Gemini.");
      return;
    }

    setLoading(true);
    setError(null);
    onReactorState("executing");

    try {
      const res = await fetch("/api/builder/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          blenderVersion,
          model: settings.model,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate Blender scene script.");
      }

      const next: BuilderProject = {
        id: crypto.randomUUID(),
        title: String(data.title || "Untitled Blender Scene"),
        prompt: prompt.trim(),
        summary: String(data.summary || ""),
        filename: String(data.filename || "spider_scene.py").replace(/[^a-zA-Z0-9._-]/g, "_"),
        objects: Array.isArray(data.objects) ? data.objects.map(String) : [],
        steps: Array.isArray(data.steps) ? data.steps : [],
        pythonScript: String(data.pythonScript || ""),
        renderNotes: String(data.renderNotes || ""),
        blenderVersion,
        createdAt: Date.now(),
      };
      onSaveProject(next);
      setSelectedId(next.id);
      setPrompt("");
      onReactorState("listening");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate Blender project.");
      onReactorState("error");
    } finally {
      setLoading(false);
    }
  };

  const testBlenderBridge = () => {
    setBridgeStatus("checking");
    setBridgeMessage(`Checking ${settings.blenderBridgeUrl}...`);
    try {
      const ws = new WebSocket(settings.blenderBridgeUrl);
      const timer = window.setTimeout(() => {
        ws.close();
        setBridgeStatus("offline");
        setBridgeMessage(
          `No Blender bridge responded at ${settings.blenderBridgeUrl}. Download and run spider_blender_bridge.py in Blender first.`
        );
      }, 2600);

      ws.onopen = () => {
        ws.send(JSON.stringify({ action: "ping" }));
      };
      ws.onmessage = (evt) => {
        window.clearTimeout(timer);
        try {
          const msg = JSON.parse(String(evt.data));
          if (msg.event === "pong" || msg.event === "ready") {
            setBridgeStatus("connected");
            setBridgeMessage(`Connected to Blender ${msg.blender_version || ""} via local bridge.`);
          }
        } catch {
          setBridgeStatus("connected");
          setBridgeMessage("Local Blender bridge responded.");
        }
        ws.close();
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        setBridgeStatus("offline");
        setBridgeMessage(
          `Unable to connect to ${settings.blenderBridgeUrl}. Ensure Blender is open with spider_blender_bridge.py active.`
        );
      };
    } catch {
      setBridgeStatus("offline");
      setBridgeMessage("WebSocket connections to localhost may be restricted in this browser context.");
    }
  };

  const sendToBlender = () => {
    if (!activeProject) return;
    setBridgeStatus("checking");
    setBridgeMessage("Sending approved bpy script to local Blender bridge...");
    onReactorState("executing");

    try {
      const ws = new WebSocket(settings.blenderBridgeUrl);
      const timer = window.setTimeout(() => {
        ws.close();
        setBridgeStatus("offline");
        setBridgeMessage(
          "Bridge timed out. Script was NOT executed in Blender — download the .py file or start spider_blender_bridge.py."
        );
        onReactorState("error");
      }, 3500);

      ws.onopen = () => {
        ws.send(JSON.stringify({ action: "execute_bpy", code: activeProject.pythonScript }));
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data));
          if (msg.event === "ready") return;
          window.clearTimeout(timer);
          if (msg.ok) {
            setBridgeStatus("connected");
            setBridgeMessage(
              `Executed in Blender! Scene now contains ${Array.isArray(msg.objects) ? msg.objects.length : 0} objects.`
            );
            onReactorState("listening");
          } else {
            setBridgeStatus("offline");
            setBridgeMessage(`Blender returned an error: ${msg.error || "Unknown error"}`);
            onReactorState("error");
          }
          ws.close();
        } catch {
          window.clearTimeout(timer);
          setBridgeStatus("offline");
          setBridgeMessage("Unexpected response from Blender bridge.");
          onReactorState("error");
          ws.close();
        }
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        setBridgeStatus("offline");
        setBridgeMessage(
          "Could not reach Blender. Script was NOT executed — start spider_blender_bridge.py inside Blender or run the downloaded .py script."
        );
        onReactorState("error");
      };
    } catch {
      setBridgeStatus("offline");
      setBridgeMessage("Direct WebSocket connection blocked. Download the .py file and run it in Blender's Scripting tab.");
      onReactorState("error");
    }
  };

  const handleCopy = async () => {
    if (!activeProject) return;
    try {
      await navigator.clipboard.writeText(activeProject.pythonScript);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    if (!activeProject) return;
    const blob = new Blob([activeProject.pythonScript], { type: "text/x-python" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeProject.filename.endsWith(".py")
      ? activeProject.filename
      : `${activeProject.filename}.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="spider-fade-in flex h-full flex-col gap-5 overflow-y-auto spider-scrollbar p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
            Builder Mode
          </h2>
          <p className="mt-1 text-sm text-[#8E95A4]">
            Plan 3D scenes, generate runnable Blender Python scripts, and dispatch to your local Blender bridge.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={testBlenderBridge}
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14171F] px-3.5 py-2 text-xs font-medium text-[#E6E9EF] transition-colors hover:border-white/25 whitespace-nowrap shrink-0"
          >
            <PlugZap className="h-3.5 w-3.5" style={{ color: bridgeStatus === "connected" ? "#22C55E" : accentHex }} />
            {bridgeStatus === "checking" ? "Checking Bridge..." : "Test Blender Bridge"}
          </button>
          <a
            href="/api/companion/spider_blender_bridge.py"
            download="spider_blender_bridge.py"
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14171F] px-3.5 py-2 text-xs font-medium text-[#E6E9EF] transition-colors hover:border-white/25 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Download Bridge
          </a>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-[#0D0F14] px-4 py-3 text-xs text-[#C7CCD6]">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0"
          style={{ color: bridgeStatus === "connected" ? "#22C55E" : "#F59E0B" }}
        />
        <div>
          <span className="font-medium text-white">
            Blender Bridge: {bridgeStatus === "connected" ? "Connected" : "Disconnected"}
          </span>
          <span className="mx-2 text-white/25">·</span>
          <span className="font-mono text-[#8E95A4]">{settings.blenderBridgeUrl}</span>
          <p className="mt-0.5 text-[#8E95A4]">{bridgeMessage}</p>
        </div>
      </div>

      <form onSubmit={handleGenerate} className="spider-panel rounded-xl p-4">
        <div className="flex flex-col gap-3">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe what to build in Blender (geometry, materials, lighting, camera, animation keyframes)..."
            rows={3}
            className="w-full resize-none rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2.5 text-sm text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#8E95A4]">
              <label htmlFor="blender-version" className="whitespace-nowrap">
                Blender Version
              </label>
              <select
                id="blender-version"
                value={blenderVersion}
                onChange={(e) => setBlenderVersion(e.target.value)}
                className="rounded-md border border-white/12 bg-[#14171F] px-2.5 py-1.5 text-xs text-white focus:outline-none"
              >
                <option value="4.3">4.3</option>
                <option value="4.2">4.2 LTS</option>
                <option value="4.0">4.0</option>
                <option value="3.6">3.6 LTS</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-45 whitespace-nowrap shrink-0"
              style={{ backgroundColor: accentHex }}
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Box className="h-3.5 w-3.5" />}
              {loading ? "Generating Script..." : "Generate Blender Script"}
            </button>
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
      </form>

      {projects.length === 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {EXAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setPrompt(sample)}
              className="rounded-xl border border-white/8 bg-[#0D0F14] p-4 text-left text-xs leading-relaxed text-[#C7CCD6] transition-colors hover:border-white/20 hover:text-white"
            >
              {sample}
            </button>
          ))}
        </div>
      )}

      {activeProject && (
        <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
          <aside className="space-y-2">
            <h3 className="text-xs font-medium text-[#8E95A4]">Saved Scene Scripts</h3>
            <div className="space-y-1.5">
              {projects.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                    p.id === activeProject.id
                      ? "border-white/25 bg-[#14171F] text-white"
                      : "border-white/8 bg-[#0D0F14] text-[#9AA1B0] hover:border-white/15"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className="min-w-0 flex-1 truncate text-left"
                  >
                    {p.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    className="shrink-0 text-[#5D6472] transition-colors hover:text-red-400"
                    aria-label={`Delete ${p.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </aside>

          <div className="space-y-4">
            <div className="spider-panel rounded-xl p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    {activeProject.title}
                  </h3>
                  <p className="mt-1 text-xs text-[#8E95A4]">
                    {activeProject.filename} · Blender {activeProject.blenderVersion} · {activeProject.objects.length} objects
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={sendToBlender}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                    style={{ backgroundColor: accentHex }}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Send to Blender
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#14171F] px-3 py-1.5 text-xs text-[#E6E9EF] hover:border-white/25 whitespace-nowrap shrink-0"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#14171F] px-3 py-1.5 text-xs text-[#E6E9EF] hover:border-white/25 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .py
                  </button>
                </div>
              </div>

              <p className="mt-3 text-sm text-[#D4D8E0]">{activeProject.summary}</p>

              {activeProject.steps.length > 0 && (
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {activeProject.steps.map((s, idx) => (
                    <div key={idx} className="rounded-lg border border-white/8 bg-[#08090C] p-3">
                      <p className="text-xs font-medium text-white">
                        {idx + 1}. {s.step}
                      </p>
                      <p className="mt-1 text-xs text-[#8E95A4]">{s.detail}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-4 overflow-hidden rounded-lg border border-white/10 bg-[#08090C]">
                <div className="border-b border-white/10 bg-[#10131A] px-3 py-1.5 font-mono text-xs text-[#8E95A4]">
                  {activeProject.filename}
                </div>
                <pre className="spider-scrollbar max-h-96 overflow-auto p-4 font-mono text-xs leading-relaxed text-[#E6E9EF]">
                  <code>{activeProject.pythonScript}</code>
                </pre>
              </div>

              {activeProject.renderNotes && (
                <p className="mt-3 text-xs text-[#8E95A4]">
                  <span className="font-medium text-[#D4D8E0]">Render notes:</span> {activeProject.renderNotes}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
