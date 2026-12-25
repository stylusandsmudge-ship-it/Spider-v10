import {
  DEFAULT_SETTINGS,
  type BuilderProject,
  type Conversation,
  type MemoryItem,
  type SpiderSettings,
  type TaskRecord,
} from "../types/spider";

const KEYS = {
  settings: "spider_v10_settings",
  conversations: "spider_v10_conversations",
  memories: "spider_v10_memories",
  tasks: "spider_v10_tasks",
  builderProjects: "spider_v10_builder_projects",
  activeConversationId: "spider_v10_active_conv",
} as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(): SpiderSettings {
  const stored = readJson<Partial<SpiderSettings>>(KEYS.settings, {});
  const merged = { ...DEFAULT_SETTINGS, ...stored };
  try {
    if (!localStorage.getItem("spider_v10_speed_v1")) {
      merged.model = "gemini-3.5-flash-lite";
      merged.thinkingLevel = "minimal";
      localStorage.setItem("spider_v10_speed_v1", "1");
      writeJson(KEYS.settings, merged);
    }
  } catch {
    // ignore storage errors
  }
  return merged;
}

export function saveSettings(settings: SpiderSettings): void {
  writeJson(KEYS.settings, settings);
}

export function loadConversations(): Conversation[] {
  const list = readJson<Conversation[]>(KEYS.conversations, []);
  if (list.length > 0) return list;
  const welcome: Conversation = {
    id: crypto.randomUUID(),
    title: "Welcome to SPIDER V10",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    mode: "chat",
    messages: [],
  };
  return [welcome];
}

export function saveConversations(conversations: Conversation[]): void {
  writeJson(KEYS.conversations, conversations.slice(0, 80));
}

export function loadActiveConversationId(): string | null {
  try {
    return localStorage.getItem(KEYS.activeConversationId);
  } catch {
    return null;
  }
}

export function saveActiveConversationId(id: string): void {
  try {
    localStorage.setItem(KEYS.activeConversationId, id);
  } catch {
    // ignore storage errors
  }
}

export function loadMemories(): MemoryItem[] {
  return readJson<MemoryItem[]>(KEYS.memories, [
    {
      id: "mem-default-1",
      title: "Preferred Assistant Identity",
      content: "Address the assistant as SPIDER and keep explanations clear, concise, and practical.",
      category: "Preference",
      enabled: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ]);
}

export function saveMemories(memories: MemoryItem[]): void {
  writeJson(KEYS.memories, memories.slice(0, 200));
}

export function loadTasks(): TaskRecord[] {
  return readJson<TaskRecord[]>(KEYS.tasks, []);
}

export function saveTasks(tasks: TaskRecord[]): void {
  writeJson(KEYS.tasks, tasks.slice(0, 100));
}

export function loadBuilderProjects(): BuilderProject[] {
  return readJson<BuilderProject[]>(KEYS.builderProjects, []);
}

export function saveBuilderProjects(projects: BuilderProject[]): void {
  writeJson(KEYS.builderProjects, projects.slice(0, 60));
}

export function exportConversationsJson(conversations: Conversation[]): string {
  return JSON.stringify(
    {
      app: "SPIDER V10",
      exportedAt: new Date().toISOString(),
      conversations,
    },
    null,
    2
  );
}

export function parseImportedConversations(raw: string): Conversation[] | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { conversations?: unknown }).conversations)
        ? (parsed as { conversations: unknown[] }).conversations
        : null;
    if (!list) return null;

    const valid: Conversation[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Partial<Conversation>;
      if (typeof obj.title !== "string" || !Array.isArray(obj.messages)) continue;
      valid.push({
        id: typeof obj.id === "string" && obj.id ? obj.id : crypto.randomUUID(),
        title: obj.title.slice(0, 120),
        createdAt: typeof obj.createdAt === "number" ? obj.createdAt : Date.now(),
        updatedAt: typeof obj.updatedAt === "number" ? obj.updatedAt : Date.now(),
        mode: obj.mode === "builder" ? "builder" : "chat",
        messages: obj.messages
          .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
          .slice(0, 200),
      });
    }
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

export function clearAllSpiderData(): void {
  for (const key of Object.values(KEYS)) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
}
