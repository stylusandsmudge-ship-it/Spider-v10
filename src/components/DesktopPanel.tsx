import React, { useState } from "react";
import {
  Check,
  Copy,
  Cpu,
  Download,
  Eye,
  HardDrive,
  Loader2,
  Monitor,
  Smartphone,
  Terminal,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type { HardwareProfile } from "../types/spider";
import { PWAInstallButton } from "./PWAInstallButton";

interface DesktopPanelProps {
  hardware: HardwareProfile | null;
  accentHex: string;
}

const ANDROID_APK_KIT = [
  {
    file: "capacitor.config.json",
    title: "Capacitor Android Config",
    detail: "Preconfigured with fullscreen dark splash screen, microphone-ready settings, and your live SPIDER V10 server URL.",
  },
  {
    file: "build_spider_apk.yml",
    title: "GitHub Actions APK Builder",
    detail: "Automated workflow that compiles a real installable SPIDER-V10.apk in the cloud with zero local Android Studio setup.",
  },
  {
    file: "ANDROID_APK_GUIDE.md",
    title: "Android APK & PWABuilder Guide",
    detail: "Step-by-step instructions to install instantly on Android or generate a signed .apk via PWABuilder or GitHub Actions.",
  },
];

const COMPANIONS = [
  {
    file: "spider_blender_bridge.py",
    title: "Blender 3D Bridge (Python)",
    detail: "Runs on ws://127.0.0.1:8765 inside Blender 3.6–4.x to execute Builder Mode scripts on the main thread.",
  },
  {
    file: "spider_windows_agent.py",
    title: "Windows 11 Automation Agent (Python)",
    detail: "Local ws://127.0.0.1:8766 service with allowlisted app launch, hardware stats, file search, and approval gates.",
  },
  {
    file: "electron_main.js",
    title: "Windows 11 Electron Shell",
    detail: "Wraps SPIDER V10 in a GPU-accelerated desktop app with global hotkey (Ctrl+Shift+S) and floating reactor window.",
  },
  {
    file: "SETUP_WINDOWS_11.md",
    title: "Installation & Installer Guide",
    detail: "Complete steps for Python dependencies, Blender integration, Vosk offline wake-word, and NSIS .exe packaging.",
  },
];

const VOICE_COMMANDS = [
  ["\"Spider Activate\"", "Wake the reactor and begin listening"],
  ["\"Good morning, Spider\"", "Trigger greeting and standby readiness"],
  ["\"Spider convert to AI chat\"", "Switch to general AI Chat Mode"],
  ["\"Spider convert to Builder Mode\"", "Switch to Blender 3D Builder Mode"],
  ["\"Spider remember [note]\"", "Save an item directly to persistent memory"],
  ["\"Spider search [query]\"", "Open Research and run grounded search"],
  ["\"Spider stop speaking\"", "Interrupt active neural voice playback"],
  ["\"Spider go to sleep\"", "Return the reactor to low-power sleeping state"],
  ["\"Spider hide the HUD\"", "Toggle Zen / minimal view"],
];

export const DesktopPanel: React.FC<DesktopPanelProps> = ({ hardware, accentHex }) => {
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [preview, setPreview] = useState<{ file: string; content: string } | null>(null);

  const fetchCompanionText = async (file: string): Promise<string> => {
    const res = await fetch(`/api/companion/${encodeURIComponent(file)}`, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Could not load ${file} (HTTP ${res.status}).`);
    }
    return res.text();
  };

  const handleDownload = async (file: string) => {
    setBusyFile(file);
    setNotice(null);
    try {
      const content = await fetchCompanionText(file);
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setNotice({ text: `Saved ${file}. If your browser blocked the file prompt, tap View or Copy.` });
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : `Failed to download ${file}.`,
        isError: true,
      });
    } finally {
      setBusyFile(null);
    }
  };

  const handleCopy = async (file: string, existingContent?: string) => {
    setBusyFile(file);
    setNotice(null);
    try {
      const content = existingContent ?? (await fetchCompanionText(file));
      await navigator.clipboard.writeText(content);
      setCopiedFile(file);
      setNotice({ text: `Copied ${file} to clipboard.` });
      window.setTimeout(() => setCopiedFile((prev) => (prev === file ? null : prev)), 2000);
    } catch {
      setNotice({ text: `Clipboard blocked — tap View to select and copy ${file} manually.`, isError: true });
    } finally {
      setBusyFile(null);
    }
  };

  const handlePreview = async (file: string) => {
    setBusyFile(file);
    setNotice(null);
    try {
      const content = await fetchCompanionText(file);
      setPreview({ file, content });
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : `Failed to open ${file}.`,
        isError: true,
      });
    } finally {
      setBusyFile(null);
    }
  };

  const renderActions = (file: string) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => handlePreview(file)}
        disabled={busyFile === file}
        className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#0D0F14] px-2.5 py-1.5 text-xs text-[#C7CCD6] transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
      >
        <Eye className="h-3.5 w-3.5" />
        View
      </button>
      <button
        type="button"
        onClick={() => handleCopy(file)}
        disabled={busyFile === file}
        className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#0D0F14] px-2.5 py-1.5 text-xs text-[#C7CCD6] transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
      >
        {copiedFile === file ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        {copiedFile === file ? "Copied" : "Copy"}
      </button>
      <button
        type="button"
        onClick={() => handleDownload(file)}
        disabled={busyFile === file}
        className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#14171F] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/30 disabled:opacity-50"
      >
        {busyFile === file ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        Download
      </button>
    </div>
  );

  return (
    <div className="spider-fade-in flex h-full flex-col gap-5 overflow-y-auto spider-scrollbar p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
            Apps, Downloads & System
          </h2>
          <p className="mt-1 text-sm text-[#8E95A4]">
            Install SPIDER V10 on Android, download the APK build kit or Windows 11 companion package, and inspect hardware capabilities.
          </p>
        </div>
        <PWAInstallButton accentHex={accentHex} />
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            notice.isError
              ? "border-red-500/35 bg-red-950/30 text-red-200"
              : "border-white/12 bg-[#12161F] text-[#D4D8E0]"
          }`}
        >
          {notice.text}
        </div>
      )}

      {hardware && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="spider-panel rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-[#8E95A4]">
              <Cpu className="h-3.5 w-3.5" style={{ color: accentHex }} />
              CPU Cores
            </div>
            <p className="mt-2 font-display text-xl font-semibold text-white tabular-nums">
              {hardware.cpuCores} Threads
            </p>
            <p className="mt-0.5 text-xs text-[#5D6472]">
              {hardware.ramGb ? `~${hardware.ramGb} GB RAM` : "RAM protected by browser"}
            </p>
          </div>
          <div className="spider-panel rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-[#8E95A4]">
              <Monitor className="h-3.5 w-3.5" style={{ color: accentHex }} />
              Graphics Tier
            </div>
            <p className="mt-2 font-display text-lg font-semibold text-white">
              {hardware.recommendedTier}
            </p>
            <p className="mt-0.5 truncate text-xs text-[#5D6472]" title={hardware.gpuRenderer}>
              {hardware.gpuRenderer}
            </p>
          </div>
          <div className="spider-panel rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-[#8E95A4]">
              <HardDrive className="h-3.5 w-3.5" style={{ color: accentHex }} />
              Local Storage
            </div>
            <p className="mt-2 font-display text-xl font-semibold text-white tabular-nums">
              {hardware.storageQuotaGb !== null ? `${hardware.storageQuotaGb} GB` : "Available"}
            </p>
            <p className="mt-0.5 text-xs text-[#5D6472] tabular-nums">
              {hardware.storageUsageMb !== null ? `${hardware.storageUsageMb} MB used` : "Persistent local store"}
            </p>
          </div>
          <div className="spider-panel rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-[#8E95A4]">
              {hardware.online ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-400" />
              )}
              Network State
            </div>
            <p className="mt-2 font-display text-xl font-semibold text-white">
              {hardware.online ? "Online" : "Offline"}
            </p>
            <p className="mt-0.5 text-xs text-[#5D6472]">{hardware.platform}</p>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-white">
            Android App & APK Build Kit
          </h3>
          <span className="text-xs text-[#8E95A4]">
            Direct `.apk` compilation requires Android SDK — use Install App, PWABuilder.com, or the GitHub Actions builder below.
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {ANDROID_APK_KIT.map((item) => (
            <div key={item.file} className="spider-panel flex flex-col justify-between gap-3 rounded-xl p-4">
              <div>
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4" style={{ color: accentHex }} />
                  <h4 className="text-sm font-medium text-white">{item.title}</h4>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#8E95A4]">{item.detail}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
                <span className="truncate font-mono text-xs text-[#5D6472]">{item.file}</span>
                {renderActions(item.file)}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-display text-base font-semibold text-white">
          Windows 11 Companion Package
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          {COMPANIONS.map((item) => (
            <div key={item.file} className="spider-panel flex flex-col justify-between gap-3 rounded-xl p-4">
              <div>
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-[#8E95A4]" />
                  <h4 className="text-sm font-medium text-white">{item.title}</h4>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#8E95A4]">{item.detail}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
                <span className="truncate font-mono text-xs text-[#5D6472]">{item.file}</span>
                {renderActions(item.file)}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="spider-panel rounded-xl p-5">
        <h3 className="font-display text-base font-semibold text-white">
          Built-in Voice Commands (Works Offline)
        </h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {VOICE_COMMANDS.map(([phrase, desc]) => (
            <div key={phrase} className="flex flex-col gap-0.5 rounded-lg border border-white/8 bg-[#08090C] px-3 py-2">
              <span className="font-mono text-xs text-white">{phrase}</span>
              <span className="text-xs text-[#8E95A4]">{desc}</span>
            </div>
          ))}
        </div>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0D0F14] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
              <span className="truncate font-mono text-xs text-white">{preview.file}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(preview.file, preview.content)}
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#14171F] px-3 py-1.5 text-xs text-white hover:border-white/30"
                >
                  {copiedFile === preview.file ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedFile === preview.file ? "Copied" : "Copy All"}
                </button>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded-md p-1 text-[#8E95A4] hover:text-white"
                  aria-label="Close file viewer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <pre className="spider-scrollbar flex-1 overflow-auto bg-[#07080B] p-4 font-mono text-xs leading-relaxed text-[#D4D8E0] select-text">
              {preview.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
