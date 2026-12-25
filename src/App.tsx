/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  ListChecks,
  Menu,
  Mic,
  MicOff,
  Monitor,
  Plus,
  Settings,
  Square,
  Volume2,
  VolumeX,
  WifiOff,
  Palette,
  Power,
  MessageSquare,
  Maximize2,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import {
  ACCENT_PRESETS,
  type AIMode,
  type BuilderProject,
  type ChatAttachment,
  type ChatMessage,
  type Conversation,
  type HardwareProfile,
  type MemoryItem,
  type NavSection,
  type ReactorState,
  type SpiderSettings,
  type TaskRecord,
} from "./types/spider";
import {
  clearAllSpiderData,
  loadBuilderProjects,
  loadConversations,
  loadMemories,
  loadSettings,
  loadTasks,
  saveActiveConversationId,
  saveBuilderProjects,
  saveConversations,
  saveMemories,
  saveSettings,
  saveTasks,
} from "./services/storage";
import { detectHardware } from "./services/hardware";
import { spiderAudio } from "./services/voiceEngine";
import { matchesWakePhrase, parseVoiceCommand } from "./services/commandParser";
import { SpiderReactor3D } from "./components/SpiderReactor3D";
import { AudioWaveform } from "./components/AudioWaveform";
import { MarkdownRenderer } from "./components/MarkdownRenderer";
import { BuilderPanel } from "./components/BuilderPanel";
import { TasksPanel } from "./components/TasksPanel";
import { ResearchPanel } from "./components/ResearchPanel";
import { MemoryPanel } from "./components/MemoryPanel";
import { StudioPanel } from "./components/StudioPanel";
import { DesktopPanel } from "./components/DesktopPanel";
import { SettingsPanel } from "./components/SettingsPanel";
import { SetupWizard } from "./components/SetupWizard";
import { FloatingReactor } from "./components/FloatingReactor";
import { ChatComposer } from "./components/ChatComposer";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { AnimatorPanel } from "./components/AnimatorPanel";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}> = [
  { id: "hud", label: "HUD", icon: MessageSquare },
  { id: "animate", label: "3D Animate", icon: Clapperboard },
  { id: "studio", label: "Studio", icon: Palette },
  { id: "builder", label: "Builder", icon: Box },
  { id: "tasks", label: "Tasks", icon: ListChecks },
  { id: "research", label: "Research", icon: Globe },
  { id: "memory", label: "Memory", icon: Database },
  { id: "desktop", label: "Desktop", icon: Monitor },
  { id: "settings", label: "Settings", icon: Settings },
];

const STATE_LABELS: Record<ReactorState, string> = {
  sleeping: "Sleeping",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
  executing: "Executing",
  error: "Attention",
  offline: "Offline",
};

const QUICK_PROMPTS_CHAT = [
  "Summarize the latest breakthroughs in local AI assistants",
  "Write a clean Python script to batch rename project renders",
  "Plan a productive 4-hour deep work schedule for today",
  "Explain how WebGL shaders simulate volumetric plasma",
];

const QUICK_PROMPTS_BUILDER = [
  "Write a Blender 4.2 script for a glowing red Spider Reactor core",
  "Create a 3-point studio lighting rig script in bpy",
  "Generate a procedural metallic turntable with 120-frame orbit camera",
  "Build an articulated robot arm with simple keyframe rotation",
];

export default function App() {
  const [settings, setSettings] = useState<SpiderSettings>(() => loadSettings());
  const [initialChat] = useState<{ list: Conversation[]; activeId: string }>(() => {
    const existing = loadConversations();
    const reusableEmpty = existing.find((c) => c.messages.length === 0);
    if (reusableEmpty) {
      return {
        list: [reusableEmpty, ...existing.filter((c) => c.id !== reusableEmpty.id)],
        activeId: reusableEmpty.id,
      };
    }
    const fresh: Conversation = {
      id: crypto.randomUUID(),
      title: settings.startOnLaunchMode === "builder" ? "New Builder Session" : "New Conversation",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      mode: settings.startOnLaunchMode || "chat",
      messages: [],
    };
    return { list: [fresh, ...existing], activeId: fresh.id };
  });
  const [conversations, setConversations] = useState<Conversation[]>(() => initialChat.list);
  const [activeConvId, setActiveConvId] = useState<string>(() => initialChat.activeId);
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [tasks, setTasks] = useState<TaskRecord[]>(() => loadTasks());
  const [builderProjects, setBuilderProjects] = useState<BuilderProject[]>(() => loadBuilderProjects());

  const [activeSection, setActiveSection] = useState<NavSection>("hud");
  const [mode, setMode] = useState<AIMode>(settings.startOnLaunchMode || "chat");
  const [reactorState, setReactorState] = useState<ReactorState>(
    navigator.onLine ? "sleeping" : "offline"
  );
  const [awakened, setAwakened] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [hardware, setHardware] = useState<HardwareProfile | null>(null);

  const [sending, setSending] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [mobileReactorExpanded, setMobileReactorExpanded] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true
  );

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const sendingRef = useRef(false);
  const settingsRef = useRef(settings);
  const modeRef = useRef(mode);
  const onlineRef = useRef(online);
  const reactorStateRef = useRef(reactorState);
  const awakenedRef = useRef(awakened);
  const sendMessageRef = useRef<(rawText: string, attachedFiles?: ChatAttachment[]) => Promise<void>>(async () => {});
  const speakTextRef = useRef<(text: string, messageId?: string) => Promise<void>>(async () => {});
  const silenceTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const pendingSpeechRef = useRef<string>("");
  const lastCommittedRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });

  settingsRef.current = settings;
  modeRef.current = mode;
  onlineRef.current = online;
  reactorStateRef.current = reactorState;
  awakenedRef.current = awakened;

  const accent = useMemo(
    () => ACCENT_PRESETS.find((a) => a.id === settings.accentId) ?? ACCENT_PRESETS[0],
    [settings.accentId]
  );

  // Sync dynamic CSS accent tokens
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--spider-accent", accent.hex);
    root.style.setProperty("--spider-accent-soft", accent.soft);
    root.style.setProperty("--spider-accent-glow", accent.glow);
  }, [accent]);

  // Persist local stores
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveConversations(conversations), [conversations]);
  useEffect(() => saveActiveConversationId(activeConvId), [activeConvId]);
  useEffect(() => saveMemories(memories), [memories]);
  useEffect(() => saveTasks(tasks), [tasks]);
  useEffect(() => saveBuilderProjects(builderProjects), [builderProjects]);

  // Scroll chat to latest message cleanly while streaming
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: sending ? "auto" : "smooth" });
  }, [conversations, activeConvId, sending]);

  // Health check + hardware detection + online/offline listeners
  useEffect(() => {
    detectHardware().then(setHardware);

    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        setGeminiConfigured(Boolean(data.geminiConfigured));
      })
      .catch(() => {
        setGeminiConfigured(false);
      });

    const onOnline = () => {
      setOnline(true);
      setReactorState((prev) => (prev === "offline" ? "listening" : prev));
      setStatusNotice("Network restored. Online AI ready.");
      detectHardware().then(setHardware);
    };
    const onOffline = () => {
      setOnline(false);
      setReactorState("offline");
      setStatusNotice("Offline mode active. Wake-word, local commands, and memory remain available.");
      detectHardware().then(setHardware);
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener?.("change", onMq);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      mq.removeEventListener?.("change", onMq);
    };
  }, []);

  // Sync speaking state with reactor
  useEffect(() => {
    spiderAudio.setSpeakingListener((isSpeaking) => {
      if (isSpeaking) {
        setReactorState("speaking");
      } else {
        setSpeakingMessageId(null);
        setReactorState((prev) =>
          prev === "speaking" ? (onlineRef.current ? "listening" : "offline") : prev
        );
      }
    });
  }, []);

  // Notice auto-clear
  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 4200);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        Boolean(target?.closest?.("input, textarea, select, [contenteditable='true']")) ||
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        Boolean(target?.isContentEditable);

      if (e.key === "Escape") {
        spiderAudio.stopSpeaking();
      }
      if (!isTyping && (e.key === "h" || e.key === "H")) {
        setSettings((prev) => ({ ...prev, hudHidden: !prev.hudHidden }));
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        createNewConversation();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? conversations[0],
    [conversations, activeConvId]
  );

  const updateSettings = useCallback((patch: Partial<SpiderSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const createNewConversation = useCallback(() => {
    const conv: Conversation = {
      id: crypto.randomUUID(),
      title: modeRef.current === "builder" ? "New Builder Session" : "New Conversation",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      mode: modeRef.current,
      messages: [],
    };
    setConversations((prev) => [conv, ...prev]);
    setActiveConvId(conv.id);
    setActiveSection("hud");
  }, []);

  const appendMessage = useCallback((convId: string, msg: ChatMessage) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== convId) return c;
        const nextTitle =
          c.messages.length === 0 && msg.role === "user"
            ? msg.content.trim().slice(0, 46) || c.title
            : c.title;
        return {
          ...c,
          title: nextTitle,
          updatedAt: Date.now(),
          messages: [...c.messages, msg],
        };
      })
    );
  }, []);

  const updateMessage = useCallback((convId: string, msgId: string, patch: Partial<ChatMessage>) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== convId) return c;
        return {
          ...c,
          updatedAt: Date.now(),
          messages: c.messages.map((m) => (m.id === msgId ? { ...m, ...patch } : m)),
        };
      })
    );
  }, []);

  const speakText = useCallback(async (text: string, messageId?: string) => {
    if (!onlineRef.current) return;
    try {
      if (messageId) setSpeakingMessageId(messageId);
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice: settingsRef.current.voice,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setStatusNotice(err.error || "Neural voice playback unavailable.");
        setSpeakingMessageId(null);
        return;
      }
      const data = await res.json();
      await spiderAudio.playWavBase64(data.audioBase64, {
        volume: settingsRef.current.volume,
        speed: settingsRef.current.speechSpeed,
      });
    } catch {
      setSpeakingMessageId(null);
      setStatusNotice("Could not play neural voice response.");
    }
  }, []);

  const sendMessage = useCallback(
    async (rawText: string, attachedFiles: ChatAttachment[] = []) => {
      const text = rawText.trim();
      if (!text && attachedFiles.length === 0) return;
      if (sendingRef.current) return;

      // Interrupt any active speech immediately
      spiderAudio.stopSpeaking();

      // Check local offline-capable voice commands first
      const cmd = parseVoiceCommand(text, settingsRef.current.wakePhrase);
      if (cmd.type === "wake") {
        setAwakened(true);
        spiderAudio.playActivationChime(settingsRef.current.volume);
        setReactorState(onlineRef.current ? "listening" : "offline");
        setStatusNotice("SPIDER V10 awakened.");
        if (settingsRef.current.autoSpeak && onlineRef.current) {
          speakText("SPIDER V10 online. How can I help you?");
        }
        return;
      }
      if (cmd.type === "stop_speaking") {
        spiderAudio.stopSpeaking();
        setStatusNotice("Speech stopped.");
        return;
      }
      if (cmd.type === "sleep") {
        spiderAudio.stopSpeaking();
        setReactorState("sleeping");
        setAwakened(false);
        setStatusNotice("SPIDER entered standby.");
        return;
      }
      if (cmd.type === "hide_hud") {
        updateSettings({ hudHidden: true });
        return;
      }
      if (cmd.type === "show_hud") {
        updateSettings({ hudHidden: false });
        return;
      }
      if (cmd.type === "switch_mode") {
        setMode(cmd.mode);
        if (cmd.mode === "builder") setActiveSection("builder");
        else setActiveSection("hud");
        const msg =
          cmd.mode === "builder"
            ? "Switched to Builder Mode. Ready for Blender 3D modeling and scripting."
            : "Switched to AI Chat Mode.";
        setStatusNotice(msg);
        if (settingsRef.current.autoSpeak && onlineRef.current) speakText(msg);
        return;
      }
      if (cmd.type === "open_section") {
        setActiveSection(cmd.section);
        setStatusNotice(`Opened ${cmd.section}.`);
        return;
      }
      if (cmd.type === "remember") {
        const mem: MemoryItem = {
          id: crypto.randomUUID(),
          title: cmd.text.slice(0, 48),
          content: cmd.text,
          category: "Fact",
          enabled: true,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setMemories((prev) => [mem, ...prev]);
        appendMessage(activeConvId, {
          id: crypto.randomUUID(),
          role: "user",
          content: text,
          timestamp: Date.now(),
          mode: modeRef.current,
        });
        const reply = `Saved to persistent memory: "${cmd.text}". You can inspect or edit it anytime in Memory.`;
        const aId = crypto.randomUUID();
        appendMessage(activeConvId, {
          id: aId,
          role: "assistant",
          content: reply,
          timestamp: Date.now(),
          mode: modeRef.current,
        });
        if (settingsRef.current.autoSpeak && onlineRef.current) speakText(reply, aId);
        return;
      }
      if (cmd.type === "local_status") {
        const hw = hardware ?? (await detectHardware());
        const summary = `System summary: ${hw.cpuCores} CPU threads, Graphics tier: ${hw.recommendedTier}, Network: ${hw.online ? "Online" : "Offline"}, Saved memories: ${memories.length}, Saved conversations: ${conversations.length}.`;
        appendMessage(activeConvId, {
          id: crypto.randomUUID(),
          role: "user",
          content: text,
          timestamp: Date.now(),
          mode: modeRef.current,
        });
        appendMessage(activeConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: summary,
          timestamp: Date.now(),
          mode: modeRef.current,
          offlineNote: !onlineRef.current,
        });
        return;
      }

      if (!onlineRef.current) {
        appendMessage(activeConvId, {
          id: crypto.randomUUID(),
          role: "user",
          content: text,
          timestamp: Date.now(),
          mode: modeRef.current,
        });
        appendMessage(activeConvId, {
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            "SPIDER is currently offline. Online AI responses require internet connectivity. Local commands (\"Spider switch to Builder Mode\", \"Spider remember ...\", \"system status\", \"go to sleep\") and your saved Memory archive remain available.",
          timestamp: Date.now(),
          mode: modeRef.current,
          offlineNote: true,
        });
        return;
      }

      const convId = activeConvId;
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: text || "Analyze the attached files.",
        timestamp: Date.now(),
        mode: modeRef.current,
        attachmentNames: attachedFiles.map((a) => a.name),
      };
      const assistantId = crypto.randomUUID();
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: Date.now(),
        mode: modeRef.current,
        model: settingsRef.current.model,
      };

      const historyPayload = [
        ...(conversations.find((c) => c.id === convId)?.messages ?? []),
        userMsg,
      ].map((m) => ({ role: m.role, content: m.content }));

      appendMessage(convId, userMsg);
      appendMessage(convId, assistantMsg);
      setSending(true);
      sendingRef.current = true;
      setReactorState("thinking");

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: historyPayload,
            mode: modeRef.current,
            model: settingsRef.current.model,
            thinkingLevel: settingsRef.current.thinkingLevel,
            enableSearch: settingsRef.current.enableWebSearch && settingsRef.current.allowInternetAccess,
            memories: settingsRef.current.memoryEnabled
              ? memories.filter((m) => m.enabled).map(({ title, content, category }) => ({ title, content, category }))
              : [],
            attachments: attachedFiles.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              data: a.data,
              kind: a.kind,
            })),
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Request failed (${res.status})`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error("Streaming response unavailable.");
        const decoder = new TextDecoder();
        let buffer = "";
        let fullText = "";
        let currentEvent = "message";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (line.startsWith("event:")) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              const rawJson = line.slice(5).trim();
              if (!rawJson) continue;
              try {
                const payload = JSON.parse(rawJson);
                if (currentEvent === "delta" && typeof payload.text === "string") {
                  fullText += payload.text;
                  updateMessage(convId, assistantId, { content: fullText });
                } else if (currentEvent === "done") {
                  updateMessage(convId, assistantId, {
                    sources: Array.isArray(payload.sources) ? payload.sources : [],
                  });
                  if (payload.searchFallback) {
                    setStatusNotice("Web search quota reached — answered directly instead.");
                  }
                } else if (currentEvent === "error") {
                  throw new Error(payload.message || "AI stream error.");
                }
              } catch (e) {
                if (currentEvent === "error") throw e;
              }
            }
          }
        }

        if (!fullText.trim()) {
          updateMessage(convId, assistantId, {
            content: "I didn't receive a response. Please try phrasing your request again.",
            error: true,
          });
          setReactorState("error");
        } else if (settingsRef.current.autoSpeak) {
          // Release send lock immediately so voice barge-in & follow-ups stay instant while speaking
          setSending(false);
          sendingRef.current = false;
          void speakText(fullText, assistantId);
          return;
        } else {
          setReactorState("listening");
        }
      } catch (err) {
        updateMessage(convId, assistantId, {
          content: err instanceof Error ? err.message : "Could not reach SPIDER AI backend.",
          error: true,
        });
        setReactorState("error");
      } finally {
        setSending(false);
        sendingRef.current = false;
      }
    },
    [activeConvId, appendMessage, conversations, hardware, memories, speakText, updateMessage, updateSettings]
  );

  // Always keep latest callbacks in refs so active SpeechRecognition never uses stale chat closures
  sendMessageRef.current = sendMessage;
  speakTextRef.current = speakText;

  // Stop / start Web Speech API continuous listening + wake-word detection
  const stopVoiceListening = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    pendingSpeechRef.current = "";
    const existing = recognitionRef.current;
    recognitionRef.current = null;
    try {
      existing?.stop();
    } catch {
      // ignore
    }
    spiderAudio.disableMic();
    setMicActive(false);
    setInterimTranscript("");
    setReactorState((prev) =>
      prev === "listening" ? (onlineRef.current ? "sleeping" : "offline") : prev
    );
  }, []);

  const startVoiceListening = useCallback(async () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    // Prevent duplicate listeners
    if (recognitionRef.current) return;

    const micOk = await spiderAudio.enableMic();
    if (!micOk) {
      setStatusNotice("Microphone access denied. Enable mic permission in your browser settings.");
      return;
    }

    if (!SpeechRec) {
      setMicActive(true);
      setReactorState("listening");
      setStatusNotice("Live audio level active. Continuous speech recognition is not supported in this browser—use Chrome or Edge for hands-free voice.");
      return;
    }

    const commitVoiceText = (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned) return;
      const now = Date.now();
      const norm = cleaned.toLowerCase();
      if (
        norm === lastCommittedRef.current.text &&
        now - lastCommittedRef.current.at < 3000
      ) {
        return;
      }
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }
      pendingSpeechRef.current = "";
      lastCommittedRef.current = { text: norm, at: now };
      setInterimTranscript("");
      void sendMessageRef.current(cleaned);
    };

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";

    rec.onresult = (event) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript ?? "";
        if (res.isFinal) finalChunk += txt;
        else interim += txt;
      }

      const heardInterim = interim.trim();
      const heardFinal = finalChunk.trim();
      const heardAll = `${heardInterim} ${heardFinal}`.trim();
      if (!heardAll) return;

      // Trigger instant awakening on interim or final speech while on blank screen
      if (!awakenedRef.current) {
        setInterimTranscript(heardInterim || heardFinal);
        if (matchesWakePhrase(heardAll, settingsRef.current.wakePhrase)) {
          setInterimTranscript("");
          setAwakened(true);
          spiderAudio.playActivationChime(settingsRef.current.volume);
          setReactorState(onlineRef.current ? "listening" : "offline");
          setStatusNotice("Welcome back. SPIDER V10 is online.");
          if (settingsRef.current.autoSpeak && onlineRef.current) {
            void speakTextRef.current("SPIDER V10 online. Reality interface active. How can I help you?");
          }
        }
        return;
      }

      // Guard against speaker self-echo while SPIDER is speaking aloud
      if (spiderAudio.isSpeaking()) {
        const lower = heardAll.toLowerCase();
        if (
          lower.includes("stop") ||
          lower.includes("be quiet") ||
          lower.includes("cancel") ||
          lower.includes("shut up")
        ) {
          spiderAudio.stopSpeaking();
          setStatusNotice("Speech stopped.");
        }
        return;
      }

      // Show live transcript
      setInterimTranscript(heardInterim || heardFinal);

      // Final transcript arrived — answer immediately!
      if (heardFinal) {
        commitVoiceText(heardFinal);
        return;
      }

      // Mobile/Chrome continuous mode often delays isFinal by several seconds:
      // auto-commit after 950ms of silence once the user finishes speaking.
      pendingSpeechRef.current = heardInterim;
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
      }
      silenceTimerRef.current = window.setTimeout(() => {
        silenceTimerRef.current = null;
        if (!spiderAudio.isSpeaking() && pendingSpeechRef.current) {
          commitVoiceText(pendingSpeechRef.current);
        }
      }, 950);
    };

    rec.onerror = (evt) => {
      if (evt.error === "not-allowed" || evt.error === "service-not-allowed") {
        setStatusNotice("Microphone permission blocked.");
        stopVoiceListening();
      } else if (evt.error === "audio-capture") {
        setStatusNotice("No microphone detected. Check your audio input device.");
        stopVoiceListening();
      }
    };

    rec.onend = () => {
      if (recognitionRef.current === rec) {
        if (restartTimerRef.current !== null) {
          window.clearTimeout(restartTimerRef.current);
        }
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          if (recognitionRef.current === rec) {
            try {
              rec.start();
            } catch {
              // ignore rapid restart collision
            }
          }
        }, 220);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setMicActive(true);
      if (reactorStateRef.current === "sleeping") {
        spiderAudio.playActivationChime(settingsRef.current.volume);
        setReactorState(onlineRef.current ? "listening" : "offline");
      }
    } catch {
      recognitionRef.current = null;
      setStatusNotice("Could not start voice listener.");
    }
  }, [stopVoiceListening]);

  const toggleMic = useCallback(() => {
    if (micActive) stopVoiceListening();
    else startVoiceListening();
  }, [micActive, startVoiceListening, stopVoiceListening]);

  const handleClearData = () => {
    clearAllSpiderData();
    const freshConv = loadConversations();
    setSettings(loadSettings());
    setConversations(freshConv);
    setActiveConvId(freshConv[0].id);
    setMemories(loadMemories());
    setTasks([]);
    setBuilderProjects([]);
    setStatusNotice("Local data cleared.");
  };

  const reactorBasePx = Math.round(
    (settings.layoutMode === "voice-only" ? 380 : settings.layoutMode === "compact" ? 210 : 280) *
      settings.reactorScale
  );

  const wakeApp = useCallback(() => {
    setAwakened(true);
    spiderAudio.playActivationChime(settingsRef.current.volume);
    setReactorState(onlineRef.current ? "listening" : "offline");
    if (settingsRef.current.autoSpeak && onlineRef.current) {
      speakText("SPIDER V10 online. How can I help you?");
    }
  }, [speakText]);

  const activeSuggestions = useMemo(
    () => (mode === "builder" ? QUICK_PROMPTS_BUILDER : QUICK_PROMPTS_CHAT),
    [mode]
  );

  // First-launch blank screen: full-bleed borderless touchable 3D reactor + SPIDER V10 name
  if (!awakened) {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-between bg-[#040507] px-6 py-10 select-none overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at 50% 50%, ${accent.soft} 0%, transparent 56%)`,
          }}
        />
        <div className="absolute inset-0">
          <SpiderReactor3D
            state={micActive ? "listening" : reactorState}
            accentHex={accent.hex}
            fullBleed={true}
            animationIntensity={settings.animationIntensity}
            orbitEnabled={true}
            onClick={() => {
              if (!micActive) {
                startVoiceListening();
              } else {
                wakeApp();
              }
            }}
          />
        </div>

        <div className="pointer-events-none relative z-10 flex flex-col items-center text-center">
          <h1 className="font-display text-3xl font-bold tracking-[0.26em] text-white sm:text-5xl">
            SPIDER <span style={{ color: accent.hex }}>V10</span>
          </h1>
          <p
            className="mt-2.5 font-mono text-xs tracking-[0.18em] text-[#D4D8E0] sm:text-sm"
            style={{ textShadow: `0 0 18px ${accent.glow}` }}
          >
            harsha the future&apos;s Tony stark
          </p>
        </div>

        <div className="relative z-10 flex flex-col items-center gap-3 text-center">
          <p className="text-xs tracking-wide text-[#8E95A4]">
            {micActive
              ? interimTranscript || `Listening — say "Spider raise for the reality"`
              : 'Tap reactor to enable voice, then say "Spider raise for the reality"'}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleMic}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-4 py-1.5 text-xs text-white transition-colors hover:border-white/30"
              style={micActive ? { borderColor: accent.hex, color: "#fff" } : undefined}
            >
              {micActive ? <Mic className="h-3.5 w-3.5" style={{ color: accent.hex }} /> : <MicOff className="h-3.5 w-3.5" />}
              {micActive ? "Listening" : "Enable Voice"}
            </button>
            <button
              type="button"
              onClick={wakeApp}
              className="text-xs text-[#9AA1B0] underline decoration-white/20 underline-offset-4 transition-colors hover:text-white"
            >
              Open
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Zen / Hidden HUD mode — full-bleed edge-to-edge reactor
  if (settings.hudHidden) {
    return (
      <div className="spider-grid-bg relative flex h-full w-full flex-col items-center justify-end bg-[#060709] pb-10">
        <div className="absolute inset-0">
          <SpiderReactor3D
            state={reactorState}
            accentHex={accent.hex}
            fullBleed={true}
            animationIntensity={settings.animationIntensity}
            orbitEnabled={true}
            onClick={toggleMic}
          />
        </div>
        <div className="relative z-10 flex flex-col items-center">
          <p className="font-display text-sm tracking-widest text-[#8E95A4]">
            {STATE_LABELS[reactorState]}
          </p>
          <button
            type="button"
            onClick={() => updateSettings({ hudHidden: false })}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#14171F]/90 px-4 py-2 text-xs font-medium text-white hover:border-white/30"
          >
            <Eye className="h-3.5 w-3.5" />
            Show HUD (H)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="spider-hud-reveal flex h-full w-full flex-col bg-[#060709] text-[#E6E9EF] overflow-hidden">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-white/8 bg-[#090B0F] px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-md p-1.5 text-[#9AA1B0] hover:bg-white/5 hover:text-white md:hidden"
            aria-label="Toggle navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="hidden rounded-md p-1.5 text-[#9AA1B0] hover:bg-white/5 hover:text-white md:inline-flex"
            aria-label="Toggle sidebar"
          >
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
          <span className="font-display text-lg font-bold tracking-[0.12em] text-white whitespace-nowrap shrink-0">
            SPIDER <span style={{ color: accent.hex }}>V10</span>
          </span>
        </div>

        {/* Mode Switcher */}
        <div className="hidden items-center gap-1 rounded-lg border border-white/10 bg-[#0D0F14] p-0.5 sm:flex">
          <button
            type="button"
            onClick={() => {
              setMode("chat");
              if (activeSection === "builder") setActiveSection("hud");
            }}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === "chat" ? "bg-white/12 text-white" : "text-[#8E95A4] hover:text-white"
            }`}
          >
            AI Chat
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("builder");
              setActiveSection("builder");
            }}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === "builder" ? "bg-white/12 text-white" : "text-[#8E95A4] hover:text-white"
            }`}
          >
            Builder Mode
          </button>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!online && (
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-400 whitespace-nowrap">
              <WifiOff className="h-3.5 w-3.5" />
              Offline
            </span>
          )}
          <span className="hidden text-xs text-[#8E95A4] sm:inline whitespace-nowrap">
            {STATE_LABELS[reactorState]}
          </span>
          <button
            type="button"
            onClick={() =>
              updateSettings({
                layoutMode: settings.layoutMode === "floating" ? "full" : "floating",
              })
            }
            className="hidden rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-[#C7CCD6] hover:border-white/25 hover:text-white lg:inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            title="Toggle floating reactor overlay"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            {settings.layoutMode === "floating" ? "Dock Core" : "Float Core"}
          </button>
          <button
            type="button"
            onClick={() => updateSettings({ hudHidden: true })}
            className="rounded-md p-1.5 text-[#8E95A4] hover:bg-white/5 hover:text-white"
            title="Hide HUD (H)"
            aria-label="Hide HUD"
          >
            <EyeOff className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleMic}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
            style={{ backgroundColor: micActive ? accent.hex : "#1B1F2A" }}
          >
            {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            {micActive ? "Mic On" : "Mic Off"}
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Sidebar Navigation */}
        <aside
          className={`${
            mobileMenuOpen ? "fixed inset-y-14 left-0 z-30 flex" : "hidden"
          } ${sidebarOpen ? "md:flex" : "md:hidden"} w-56 shrink-0 flex-col border-r border-white/8 bg-[#090B0F]`}
        >
          <div className="p-3">
            <button
              type="button"
              onClick={createNewConversation}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#12151C] px-3 py-2 text-xs font-medium text-white transition-colors hover:border-white/25"
            >
              <Plus className="h-3.5 w-3.5" />
              New Session
            </button>
          </div>

          <nav className="flex-1 space-y-0.5 overflow-y-auto spider-scrollbar px-2">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveSection(id);
                    setMobileMenuOpen(false);
                    if (id === "builder") setMode("builder");
                    else if (id === "hud" && mode === "builder") setMode("chat");
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active ? "bg-white/10 text-white" : "text-[#8E95A4] hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon
                    className="h-4 w-4 shrink-0"
                    style={active ? { color: accent.hex } : undefined}
                  />
                  {label}
                </button>
              );
            })}

            <div className="mt-5 border-t border-white/8 pt-3">
              <p className="px-3 pb-1.5 text-[11px] font-medium text-[#5D6472]">Recent Sessions</p>
              <div className="space-y-0.5">
                {conversations.slice(0, 6).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveConvId(c.id);
                      setActiveSection("hud");
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full truncate rounded-md px-3 py-1.5 text-left text-xs transition-colors ${
                      c.id === activeConvId && activeSection === "hud"
                        ? "bg-white/8 text-white"
                        : "text-[#7F8694] hover:bg-white/5 hover:text-[#D4D8E0]"
                    }`}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            </div>
          </nav>

          <div className="space-y-2 border-t border-white/8 p-3 text-xs text-[#7F8694]">
            <p className="truncate text-center font-mono text-[10px] tracking-wide text-[#9AA1B0]">
              harsha the future&apos;s Tony stark
            </p>
            <PWAInstallButton accentHex={accent.hex} compact={true} />
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="w-full rounded-md border border-white/10 py-1.5 text-center text-[#C7CCD6] transition-colors hover:border-white/25 hover:text-white"
            >
              Setup Wizard
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden spider-grid-bg">
          {statusNotice && (
            <div className="absolute right-4 top-3 z-20 rounded-lg border border-white/15 bg-[#12151D] px-3.5 py-2 text-xs text-[#E6E9EF] shadow-lg">
              {statusNotice}
            </div>
          )}

          {activeSection === "hud" && (
            <div
              className={`flex h-full min-h-0 flex-1 flex-col ${
                settings.layoutMode === "chat-only" || settings.layoutMode === "voice-only"
                  ? "lg:grid lg:grid-cols-1"
                  : "lg:grid lg:grid-cols-[minmax(300px,420px)_1fr]"
              }`}
            >
              {/* Reactor Stage — Compact bar on mobile/tablet so chat responses stay prominent, full stage on desktop */}
              {settings.layoutMode !== "chat-only" && settings.layoutMode !== "floating" && (
                <section className="shrink-0 border-b border-white/8 bg-[#090B0F]/80 lg:border-b-0 lg:border-r lg:bg-transparent lg:flex lg:flex-col lg:items-center lg:justify-center lg:p-6">
                  {/* Mobile / narrow compact header strip */}
                  {!isDesktop && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {!mobileReactorExpanded && (
                          <SpiderReactor3D
                            state={reactorState}
                            accentHex={accent.hex}
                            size={52}
                            animationIntensity={settings.animationIntensity}
                            orbitEnabled={false}
                            onClick={toggleMic}
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-display text-xs font-semibold tracking-[0.16em] text-white">
                            {STATE_LABELS[reactorState]}
                          </p>
                          <p className="truncate text-[11px] text-[#8E95A4]">
                            {micActive
                              ? interimTranscript || "Listening..."
                              : settings.autoSpeak
                                ? "Voice replies on"
                                : "Text mode"}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={toggleMic}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: micActive ? accent.hex : "#181C26" }}
                          aria-label={micActive ? "Turn mic off" : "Turn mic on"}
                        >
                          {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSettings({ autoSpeak: !settings.autoSpeak })}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-[#14171F] text-[#C7CCD6]"
                          aria-label={settings.autoSpeak ? "Mute voice replies" : "Unmute voice replies"}
                        >
                          {settings.autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobileReactorExpanded((v) => !v)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/12 bg-[#14171F] px-2.5 text-[11px] text-[#C7CCD6]"
                          aria-label={mobileReactorExpanded ? "Collapse reactor" : "Expand reactor"}
                        >
                          {mobileReactorExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          Core
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Expanded reactor on mobile (when toggled) OR always visible on desktop */}
                  {(isDesktop || mobileReactorExpanded) && (
                    <div className="flex w-full flex-col items-center border-t border-white/8 px-4 py-4 lg:h-full lg:max-w-sm lg:border-t-0 lg:px-0 lg:py-6">
                      <div
                        className="relative w-full"
                        style={{
                          height: isDesktop
                            ? Math.min(440, Math.max(260, reactorBasePx + 40))
                            : Math.min(340, Math.max(250, window.innerHeight * 0.42)),
                        }}
                      >
                        <SpiderReactor3D
                          state={reactorState}
                          accentHex={accent.hex}
                          fullBleed={true}
                          allowFullscreenZoom={true}
                          animationIntensity={settings.animationIntensity}
                          orbitEnabled={true}
                          onClick={() => {
                            if (reactorState === "sleeping") {
                              spiderAudio.playActivationChime(settings.volume);
                              setReactorState(online ? "listening" : "offline");
                            } else if (reactorState === "speaking") {
                              spiderAudio.stopSpeaking();
                            } else {
                              toggleMic();
                            }
                          }}
                        />
                      </div>

                      <div className="mt-2 text-center lg:mt-3">
                        <p className="font-display text-sm font-semibold tracking-[0.2em] text-white">
                          {STATE_LABELS[reactorState]}
                        </p>
                        <p className="mt-0.5 text-xs text-[#8E95A4]">
                          {micActive
                            ? interimTranscript || `Listening · Say "${settings.wakePhrase}"`
                            : "Drag to spin · Pinch/scroll to zoom · Tap to speak"}
                        </p>
                      </div>

                      <div className="mt-4 w-full px-2">
                        <AudioWaveform state={reactorState} accentHex={accent.hex} height={42} />
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={toggleMic}
                          className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap"
                          style={{ backgroundColor: micActive ? accent.hex : "#181C26" }}
                        >
                          {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                          {micActive ? "Listening" : "Activate Voice"}
                        </button>

                        {reactorState === "speaking" ? (
                          <button
                            type="button"
                            onClick={() => spiderAudio.stopSpeaking()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#14171F] px-3 py-2 text-xs text-white hover:border-white/30"
                          >
                            <Square className="h-3 w-3" />
                            Stop
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              spiderAudio.stopSpeaking();
                              setReactorState(online ? "sleeping" : "offline");
                              setAwakened(false);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#14171F] px-3 py-2 text-xs text-[#C7CCD6] hover:text-white"
                          >
                            <Power className="h-3.5 w-3.5" />
                            Sleep
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => updateSettings({ autoSpeak: !settings.autoSpeak })}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#14171F] px-3 py-2 text-xs text-[#C7CCD6] hover:text-white"
                          title="Toggle spoken responses"
                        >
                          {settings.autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                          {settings.autoSpeak ? "Voice On" : "Muted"}
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Conversational Chat Panel */}
              {settings.layoutMode !== "voice-only" && (
                <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#060709]/65">
                  <div className="spider-scrollbar flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
                    {activeConversation.messages.length === 0 ? (
                      <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center text-center">
                        <h1
                          className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl"
                          style={{ textWrap: "balance" }}
                        >
                          How can I help you today?
                        </h1>
                        <p className="mt-2 max-w-md text-sm text-[#8E95A4]">
                          {mode === "builder"
                            ? "Builder Mode is active for Blender Python scripts, 3D modeling plans, and lighting setups."
                            : "Ask a question, upload a file, or pick a suggestion below — replies stream right here."}
                        </p>
                      </div>
                    ) : (
                      <div className="mx-auto max-w-3xl space-y-6 pb-2">
                        {activeConversation.messages.map((msg, idx) => {
                          const isLastStreaming =
                            sending &&
                            idx === activeConversation.messages.length - 1 &&
                            msg.role === "assistant";
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col gap-1.5 ${
                                msg.role === "user" ? "items-end" : "items-start"
                              }`}
                            >
                              <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                                {msg.role === "assistant" && (
                                  <span
                                    className={`inline-block h-2 w-2 rounded-full ${
                                      isLastStreaming ? "animate-pulse" : ""
                                    }`}
                                    style={{ backgroundColor: msg.error ? "#EF4444" : accent.hex }}
                                  />
                                )}
                                <span className="font-medium text-[#C7CCD6]">
                                  {msg.role === "user" ? "You" : "SPIDER V10"}
                                </span>
                                <span className="tabular-nums">
                                  {new Date(msg.timestamp).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                                {msg.offlineNote && <span>· Offline</span>}
                              </div>

                              <div
                                className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                                  msg.role === "user"
                                    ? "border border-white/12 bg-[#161A24] text-white"
                                    : msg.error
                                      ? "border border-red-500/35 bg-red-950/25 text-red-200"
                                      : "w-full border border-white/8 bg-[#0D1016] text-[#E6E9EF] sm:max-w-[94%]"
                                }`}
                              >
                                {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                                  <p className="mb-1.5 text-xs text-[#8E95A4]">
                                    Attached: {msg.attachmentNames.join(", ")}
                                  </p>
                                )}
                                {msg.role === "assistant" ? (
                                  msg.content ? (
                                    <MarkdownRenderer content={msg.content} />
                                  ) : (
                                    <div className="flex items-center gap-1.5 py-0.5 text-xs text-[#9AA1B0]">
                                      <span>Thinking</span>
                                      <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
                                      <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
                                      <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-current" />
                                    </div>
                                  )
                                ) : (
                                  <p className="whitespace-pre-wrap">{msg.content}</p>
                                )}

                                {msg.sources && msg.sources.length > 0 && (
                                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-white/8 pt-2.5">
                                    {msg.sources.map((src, i) => (
                                      <a
                                        key={i}
                                        href={src.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-xs text-[#A3AABB] underline decoration-white/20 underline-offset-2 hover:text-white"
                                      >
                                        <ExternalLink className="h-3 w-3 shrink-0" />
                                        <span className="max-w-[200px] truncate">{src.title}</span>
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {msg.role === "assistant" && msg.content && !msg.error && (
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (speakingMessageId === msg.id) {
                                        spiderAudio.stopSpeaking();
                                      } else {
                                        speakText(msg.content, msg.id);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 text-xs text-[#7F8694] transition-colors hover:text-white"
                                  >
                                    {speakingMessageId === msg.id ? (
                                      <>
                                        <Square className="h-3 w-3" />
                                        Stop
                                      </>
                                    ) : (
                                      <>
                                        <Volume2 className="h-3 w-3" />
                                        Speak
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(msg.content).catch(() => {});
                                      setCopiedMessageId(msg.id);
                                      window.setTimeout(() => {
                                        setCopiedMessageId((prev) => (prev === msg.id ? null : prev));
                                      }, 1800);
                                    }}
                                    className="inline-flex items-center gap-1 text-xs text-[#7F8694] transition-colors hover:text-white"
                                  >
                                    {copiedMessageId === msg.id ? (
                                      <>
                                        <Check className="h-3 w-3" />
                                        Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        Copy
                                      </>
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                        <div ref={messagesEndRef} />
                      </div>
                    )}
                  </div>

                  {/* Composer + Always-visible Suggestions */}
                  <ChatComposer
                    online={online}
                    mode={mode}
                    sending={sending}
                    accentHex={accent.hex}
                    modelName={settings.model}
                    webSearchOn={settings.enableWebSearch && settings.allowInternetAccess}
                    memoryOn={settings.memoryEnabled}
                    suggestions={activeSuggestions}
                    onSend={sendMessage}
                    onNotice={setStatusNotice}
                    onToggleWebSearch={() =>
                      updateSettings({ enableWebSearch: !settings.enableWebSearch })
                    }
                  />
                </section>
              )}
            </div>
          )}

          {activeSection === "animate" && (
            <AnimatorPanel accentHex={accent.hex} />
          )}

          {activeSection === "builder" && (
            <BuilderPanel
              settings={settings}
              projects={builderProjects}
              online={online}
              accentHex={accent.hex}
              onSaveProject={(p) => setBuilderProjects((prev) => [p, ...prev])}
              onDeleteProject={(id) => setBuilderProjects((prev) => prev.filter((p) => p.id !== id))}
              onReactorState={setReactorState}
            />
          )}

          {activeSection === "tasks" && (
            <TasksPanel
              settings={settings}
              tasks={tasks}
              online={online}
              accentHex={accent.hex}
              onAddTask={(t) => setTasks((prev) => [t, ...prev])}
              onUpdateTask={(t) => setTasks((prev) => prev.map((x) => (x.id === t.id ? t : x)))}
              onDeleteTask={(id) => setTasks((prev) => prev.filter((x) => x.id !== id))}
              onReactorState={setReactorState}
            />
          )}

          {activeSection === "research" && (
            <ResearchPanel
              settings={settings}
              online={online}
              accentHex={accent.hex}
              onReactorState={setReactorState}
            />
          )}

          {activeSection === "memory" && (
            <MemoryPanel
              conversations={conversations}
              activeConversationId={activeConvId}
              memories={memories}
              memoryEnabled={settings.memoryEnabled}
              accentHex={accent.hex}
              onSelectConversation={(id) => {
                setActiveConvId(id);
                setActiveSection("hud");
              }}
              onRenameConversation={(id, title) =>
                setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)))
              }
              onDeleteConversation={(id) => {
                setConversations((prev) => {
                  const next = prev.filter((c) => c.id !== id);
                  if (next.length === 0) {
                    const fallback: Conversation = {
                      id: crypto.randomUUID(),
                      title: "New Conversation",
                      createdAt: Date.now(),
                      updatedAt: Date.now(),
                      mode: "chat",
                      messages: [],
                    };
                    setActiveConvId(fallback.id);
                    return [fallback];
                  }
                  if (activeConvId === id) setActiveConvId(next[0].id);
                  return next;
                });
              }}
              onImportConversations={(imported) =>
                setConversations((prev) => [...imported, ...prev])
              }
              onAddMemory={(m) => setMemories((prev) => [m, ...prev])}
              onUpdateMemory={(m) => setMemories((prev) => prev.map((x) => (x.id === m.id ? m : x)))}
              onDeleteMemory={(id) => setMemories((prev) => prev.filter((x) => x.id !== id))}
              onToggleMemoryEnabled={(enabled) => updateSettings({ memoryEnabled: enabled })}
            />
          )}

          {activeSection === "studio" && (
            <StudioPanel
              settings={settings}
              online={online}
              accentHex={accent.hex}
              onReactorState={setReactorState}
              onOpenAnimator={() => setActiveSection("animate")}
            />
          )}

          {activeSection === "desktop" && (
            <DesktopPanel hardware={hardware} accentHex={accent.hex} />
          )}

          {activeSection === "settings" && (
            <SettingsPanel
              settings={settings}
              geminiConfigured={geminiConfigured}
              onUpdate={updateSettings}
              onOpenWizard={() => setWizardOpen(true)}
              onClearData={handleClearData}
            />
          )}
        </main>
      </div>

      {/* Floating Detached Reactor */}
      {settings.layoutMode === "floating" && (
        <FloatingReactor
          state={reactorState}
          accentHex={accent.hex}
          micActive={micActive}
          animationIntensity={settings.animationIntensity}
          onToggleMic={toggleMic}
          onStopSpeaking={() => spiderAudio.stopSpeaking()}
          onDockBack={() => updateSettings({ layoutMode: "full" })}
        />
      )}

      {/* Setup Wizard Modal */}
      {wizardOpen && (
        <SetupWizard
          settings={settings}
          accentHex={accent.hex}
          onUpdate={updateSettings}
          onClose={() => setWizardOpen(false)}
        />
      )}
    </div>
  );
}
