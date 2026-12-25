export type ParsedCommand =
  | { type: "wake" }
  | { type: "greeting" }
  | { type: "capabilities" }
  | { type: "switch_mode"; mode: "chat" | "builder" }
  | { type: "stop_speaking" }
  | { type: "sleep" }
  | { type: "hide_hud" }
  | { type: "show_hud" }
  | { type: "open_section"; section: "hud" | "animate" | "builder" | "tasks" | "research" | "memory" | "studio" | "desktop" | "settings" }
  | { type: "remember"; text: string }
  | { type: "search"; query: string }
  | { type: "local_status" }
  | { type: "none" };

const WAKE_PATTERNS = [
  "spider raise for the reality",
  "spider rise for the reality",
  "spider raise for reality",
  "spider rise for reality",
  "spider race for the reality",
  "raise for the reality",
  "rise for the reality",
  "spider activate",
  "spider awaken",
  "wake up spider",
];

export function matchesWakePhrase(rawInput: string, customPhrase = "spider raise for the reality"): boolean {
  const text = rawInput.toLowerCase().replace(/[.,!?'"-]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return false;
  const custom = customPhrase.toLowerCase().replace(/[.,!?'"-]/g, " ").replace(/\s+/g, " ").trim();
  if (custom && text.includes(custom)) return true;
  if (WAKE_PATTERNS.some((p) => text.includes(p))) return true;
  if (text.includes("spider") && (text.includes("reality") || text.includes("activate") || text.includes("wake up"))) {
    return true;
  }
  return false;
}

export function parseVoiceCommand(input: string, wakePhrase = "spider raise for the reality"): ParsedCommand {
  const raw = input.trim();
  const text = raw.toLowerCase().replace(/[.,!?]/g, "").trim();

  if (!text) return { type: "none" };

  if (matchesWakePhrase(text, wakePhrase)) {
    return { type: "wake" };
  }

  if (
    text === "stop" ||
    text === "stop speaking" ||
    text === "spider stop speaking" ||
    text === "spider stop" ||
    text === "be quiet" ||
    text === "silence"
  ) {
    return { type: "stop_speaking" };
  }

  if (
    text === "go to sleep" ||
    text === "spider go to sleep" ||
    text === "sleep mode" ||
    text === "standby"
  ) {
    return { type: "sleep" };
  }

  if (text.includes("hide the hud") || text.includes("hide hud") || text.includes("zen mode")) {
    return { type: "hide_hud" };
  }

  if (text.includes("show the hud") || text.includes("show hud")) {
    return { type: "show_hud" };
  }

  if (
    text.includes("convert to builder mode") ||
    text.includes("switch to builder mode") ||
    text.includes("activate builder mode") ||
    text === "builder mode"
  ) {
    return { type: "switch_mode", mode: "builder" };
  }

  if (
    text.includes("convert to ai chat") ||
    text.includes("switch to ai chat") ||
    text.includes("switch to chat mode") ||
    text === "ai chat mode"
  ) {
    return { type: "switch_mode", mode: "chat" };
  }

  if (text === "good morning spider" || text === "good morning" || text === "hello spider") {
    return { type: "greeting" };
  }

  if (text === "what can you do" || text === "spider what can you do") {
    return { type: "capabilities" };
  }

  if (text.includes("system status") || text.includes("hardware info") || text.includes("check system")) {
    return { type: "local_status" };
  }

  if (text.includes("open settings") || text.includes("show settings")) {
    return { type: "open_section", section: "settings" };
  }
  if (text.includes("open memory") || text.includes("show memory") || text.includes("conversation history")) {
    return { type: "open_section", section: "memory" };
  }
  if (text.includes("open tasks") || text.includes("show tasks")) {
    return { type: "open_section", section: "tasks" };
  }
  if (text.includes("open research") || text.includes("show research")) {
    return { type: "open_section", section: "research" };
  }
  if (text.includes("open builder") || text.includes("start a new animation project")) {
    return { type: "open_section", section: "builder" };
  }
  if (text.includes("open studio") || text.includes("image generation") || text.includes("video generation")) {
    return { type: "open_section", section: "studio" };
  }
  if (
    text.includes("open animator") ||
    text.includes("open animation") ||
    text.includes("3d animation") ||
    text.includes("animation maker")
  ) {
    return { type: "open_section", section: "animate" };
  }

  const rememberMatch = raw.match(/^(?:spider[, ]+)?remember(?:\s+that|\s+this)?\s+(.+)$/i);
  if (rememberMatch?.[1]) {
    return { type: "remember", text: rememberMatch[1].trim() };
  }

  const searchMatch = raw.match(/^(?:spider[, ]+)?search(?:\s+the\s+internet|\s+for|\s+web)?\s+(.+)$/i);
  if (searchMatch?.[1] && !searchMatch[1].toLowerCase().includes("previous project")) {
    return { type: "search", query: searchMatch[1].trim() };
  }

  return { type: "none" };
}
