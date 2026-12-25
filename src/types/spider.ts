export type ReactorState =
  | "sleeping"
  | "listening"
  | "thinking"
  | "speaking"
  | "executing"
  | "error"
  | "offline";

export type AIMode = "chat" | "builder";

export type NavSection =
  | "hud"
  | "animate"
  | "builder"
  | "tasks"
  | "research"
  | "memory"
  | "studio"
  | "desktop"
  | "settings";

export type LayoutMode =
  | "full"
  | "compact"
  | "floating"
  | "chat-only"
  | "voice-only";

export type AccentPreset = {
  id: string;
  label: string;
  hex: string;
  soft: string;
  glow: string;
};

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: "spider-red",
    label: "Spider Red",
    hex: "#E62429",
    soft: "rgba(230, 36, 41, 0.14)",
    glow: "rgba(230, 36, 41, 0.38)",
  },
  {
    id: "crimson-ember",
    label: "Crimson Ember",
    hex: "#FF3B30",
    soft: "rgba(255, 59, 48, 0.14)",
    glow: "rgba(255, 59, 48, 0.36)",
  },
  {
    id: "arctic-steel",
    label: "Arctic Steel",
    hex: "#38BDF8",
    soft: "rgba(56, 189, 248, 0.14)",
    glow: "rgba(56, 189, 248, 0.34)",
  },
  {
    id: "amber-core",
    label: "Amber Core",
    hex: "#F59E0B",
    soft: "rgba(245, 158, 11, 0.14)",
    glow: "rgba(245, 158, 11, 0.34)",
  },
  {
    id: "titanium-silver",
    label: "Titanium Silver",
    hex: "#CBD5E1",
    soft: "rgba(203, 213, 225, 0.12)",
    glow: "rgba(203, 213, 225, 0.30)",
  },
];

export interface CitationSource {
  title: string;
  url: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: "image" | "text" | "audio" | "document";
  data: string;
  sizeBytes: number;
  previewUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  mode: AIMode;
  model?: string;
  sources?: CitationSource[];
  attachmentNames?: string[];
  error?: boolean;
  offlineNote?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  mode: AIMode;
  messages: ChatMessage[];
}

export type MemoryCategory = "Preference" | "Project" | "Fact" | "Workflow";

export interface MemoryItem {
  id: string;
  title: string;
  content: string;
  category: MemoryCategory;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TaskStep {
  id: string;
  label: string;
  tool: string;
  detail: string;
  requiresApproval: boolean;
  status: "pending" | "awaiting_approval" | "approved" | "completed" | "skipped" | "error";
  note?: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  objective: string;
  riskLevel: string;
  createdAt: number;
  status: "active" | "awaiting_approval" | "completed" | "cancelled";
  steps: TaskStep[];
}

export interface BuilderProject {
  id: string;
  title: string;
  prompt: string;
  summary: string;
  filename: string;
  objects: string[];
  steps: Array<{ step: string; detail: string }>;
  pythonScript: string;
  renderNotes: string;
  blenderVersion: string;
  createdAt: number;
}

export interface HardwareProfile {
  cpuCores: number;
  ramGb: number | null;
  gpuRenderer: string;
  webgl2: boolean;
  isSoftwareGl: boolean;
  storageQuotaGb: number | null;
  storageUsageMb: number | null;
  recommendedTier: "Ultra GPU" | "Balanced" | "Eco Software Fallback";
  platform: string;
  online: boolean;
}

export interface SpiderSettings {
  model: "gemini-helium" | "gemini-3.5-flash-lite";
  thinkingLevel: "minimal" | "low" | "medium" | "high";
  voice: "Charon" | "Fenrir" | "Puck" | "Kore" | "Zephyr";
  speechSpeed: number;
  volume: number;
  autoSpeak: boolean;
  continuousListening: boolean;
  wakeWordEnabled: boolean;
  wakePhrase: string;
  wakeSensitivity: number; // 0.1 to 1.0
  enableWebSearch: boolean;
  memoryEnabled: boolean;
  autoSaveMemories: boolean;
  accentId: string;
  layoutMode: LayoutMode;
  reactorScale: number; // 0.65 to 1.35
  animationIntensity: number; // 0.25 to 1.5
  blenderVersion: string;
  blenderBridgeUrl: string;
  windowsAgentUrl: string;
  allowDesktopAutomation: boolean;
  requireDestructiveConfirm: boolean;
  allowInternetAccess: boolean;
  hudHidden: boolean;
  setupComplete: boolean;
  startOnLaunchMode: AIMode;
}

export const DEFAULT_SETTINGS: SpiderSettings = {
  model: "gemini-3.5-flash-lite",
  thinkingLevel: "minimal",
  voice: "Charon",
  speechSpeed: 1.0,
  volume: 0.9,
  autoSpeak: true,
  continuousListening: false,
  wakeWordEnabled: true,
  wakePhrase: "spider raise for the reality",
  wakeSensitivity: 0.65,
  enableWebSearch: false,
  memoryEnabled: true,
  autoSaveMemories: false,
  accentId: "spider-red",
  layoutMode: "full",
  reactorScale: 1.0,
  animationIntensity: 1.0,
  blenderVersion: "4.2",
  blenderBridgeUrl: "ws://127.0.0.1:8765",
  windowsAgentUrl: "ws://127.0.0.1:8766",
  allowDesktopAutomation: false,
  requireDestructiveConfirm: true,
  allowInternetAccess: true,
  hudHidden: false,
  setupComplete: false,
  startOnLaunchMode: "chat",
};
