import { GoogleGenAI } from "@google/genai";

export const ALLOWED_MODELS = new Set<string>([
  "gemini-helium",
  "gemini-3.5-flash-lite",
]);

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

export const ALLOWED_VOICES = new Set<string>([
  "Charon",
  "Fenrir",
  "Puck",
  "Kore",
  "Zephyr",
]);

export function getApiKey(): string {
  return process.env.GEMINI_API_KEY?.trim() ?? "";
}

export function isGeminiConfigured(): boolean {
  const key = getApiKey();
  return Boolean(key && key !== "MY_GEMINI_API_KEY");
}

let cachedAi: GoogleGenAI | null = null;
let cachedAudioAi: GoogleGenAI | null = null;
let cachedMediaBetaAi: GoogleGenAI | null = null;

export function getAiClient(): GoogleGenAI {
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: getApiKey(),
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAi;
}

export function getAudioAiClient(): GoogleGenAI {
  if (!cachedAudioAi) {
    cachedAudioAi = new GoogleGenAI({
      apiKey: getApiKey(),
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAudioAi;
}

export function getMediaBetaAiClient(): GoogleGenAI {
  if (!cachedMediaBetaAi) {
    cachedMediaBetaAi = new GoogleGenAI({
      apiKey: getApiKey(),
      apiVersion: "v1beta",
      httpOptions: {
        timeout: 300_000,
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedMediaBetaAi;
}

export function sanitizeModel(requested?: string): string {
  if (requested && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return DEFAULT_MODEL;
}

export function sanitizeVoice(requested?: string): string {
  if (requested && ALLOWED_VOICES.has(requested)) {
    return requested;
  }
  return "Charon";
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch =
    (err as { status?: number })?.status ??
    (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")
      ? 429
      : raw.includes("403") || raw.includes("PERMISSION_DENIED")
        ? 403
        : raw.includes("API_KEY_INVALID")
          ? 400
          : raw.includes("404") || raw.includes("NOT_FOUND")
            ? 404
            : 500);

  if (statusMatch === 403 || raw.includes("API_KEY_INVALID")) {
    return {
      status: statusMatch,
      message:
        "Gemini API credentials could not be verified. Check the configured key in Settings > Secrets.",
    };
  }
  if (statusMatch === 429) {
    return {
      status: 429,
      message:
        "API rate limit or quota reached. Wait a moment or check billing tier in Settings > Secrets.",
    };
  }
  if (statusMatch === 404) {
    return {
      status: 404,
      message:
        "The requested Gemini model endpoint was not found. Switch to gemini-helium or retry shortly.",
    };
  }
  return {
    status: statusMatch >= 400 && statusMatch < 600 ? statusMatch : 500,
    message: raw.slice(0, 320) || "Unexpected upstream AI error.",
  };
}

export interface CitationSource {
  title: string;
  url: string;
}

export function extractCitations(steps: unknown): CitationSource[] {
  const sources: CitationSource[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(steps)) return sources;

  for (const step of steps) {
    if (step && typeof step === "object" && (step as { type?: string }).type === "model_output") {
      const content = (step as { content?: unknown[] }).content;
      if (!Array.isArray(content)) continue;
      for (const block of content) {
        if (block && typeof block === "object" && (block as { type?: string }).type === "text") {
          const annotations = (block as { annotations?: unknown[] }).annotations;
          if (!Array.isArray(annotations)) continue;
          for (const ann of annotations) {
            if (
              ann &&
              typeof ann === "object" &&
              (ann as { type?: string }).type === "url_citation"
            ) {
              const url = String((ann as { url?: string }).url ?? "").trim();
              if (!url || (!url.startsWith("https://") && !url.startsWith("http://"))) continue;
              if (seen.has(url)) continue;
              seen.add(url);
              const title = String((ann as { title?: string }).title ?? url).trim();
              sources.push({ title, url });
            }
          }
        }
      }
    }
  }
  return sources;
}

export async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable =
        msg.includes("503") ||
        msg.includes("500") ||
        msg.includes("ECONNRESET") ||
        msg.includes("ETIMEDOUT");
      if (!retryable || i === retries) throw err;
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, i)));
    }
  }
  throw lastErr;
}
