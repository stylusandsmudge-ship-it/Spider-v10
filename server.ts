import dotenv from "dotenv";
dotenv.config();

import express, { type Request, type Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import {
  extractCitations,
  formatGeminiError,
  getAiClient,
  getAudioAiClient,
  getMediaBetaAiClient,
  isGeminiConfigured,
  sanitizeModel,
  sanitizeVoice,
  withRetry,
} from "./server/gemini.ts";
import { COMPANION_FILES } from "./server/companionFiles.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const startedAt = Date.now();

app.use(express.json({ limit: "12mb" }));

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface IncomingAttachment {
  name: string;
  mimeType: string;
  data: string; // base64 for image/audio/pdf or raw utf8 text for code/text
  kind: "image" | "text" | "audio" | "document";
}

function buildSpiderSystemInstruction(
  mode: "chat" | "builder",
  memories: Array<{ title: string; content: string; category: string }>,
  enableSearch: boolean
): string {
  const memoryBlock =
    memories.length > 0
      ? `\n\nSaved User Memories (reference naturally when relevant, never fabricate memories):\n${memories
          .slice(0, 20)
          .map((m) => `- [${m.category}] ${m.title}: ${m.content}`)
          .join("\n")}`
      : "";

  const basePersona = `You are SPIDER V10, a next-generation personal AI assistant running in a futuristic Windows 11 HUD.
Personality: Intelligent, calm, professional, friendly, confident without arrogance, concise when appropriate, deeply clear on complex subjects.
Rules:
- Never pretend to have executed a local Windows action, opened an application, or manipulated Blender directly unless the user confirms execution via a connected companion bridge.
- If the user asks you to run a local action or build inside Blender, provide accurate, immediately usable scripts or clear step-by-step plans and state honestly what requires the connected local companion agent.
- Format code cleanly in fenced markdown blocks. Keep voice-friendly spoken prose natural and avoid cluttered symbols in conversational replies.
- ${
    enableSearch
      ? "Web search grounding is enabled: rely on grounded results and never invent URLs or sources."
      : "Web search grounding is currently off."
  }${memoryBlock}`;

  if (mode === "builder") {
    return `${basePersona}

ACTIVE MODE: BUILDER MODE (Blender 3D & Technical Creation)
Focus on:
- Blender 3.6–4.x Python (bpy) scripting, procedural modeling, PBR materials, Principled BSDF nodes, studio 3-point lighting, cameras, animation keyframes, timeline control, and rendering setup.
- Always provide clean, runnable Blender bpy scripts that avoid deprecated APIs (e.g., use 'Specular IOR Level' safely with fallbacks across Blender 3.6 and 4.x).
- Clearly list the modeling steps, scene hierarchy, and render settings.`;
  }

  return `${basePersona}

ACTIVE MODE: AI CHAT MODE
Provide natural multi-turn reasoning, coding help, mathematics, research synthesis, planning, troubleshooting, and creative assistance.`;
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    name: "SPIDER V10",
    version: "10.0.0",
    geminiConfigured: isGeminiConfigured(),
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    availableModels: [
      { id: "gemini-helium", label: "Gemini Helium", description: "Balanced reasoning, coding, search & multimodal" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", description: "Ultra-low latency conversational replies" },
    ],
    availableVoices: [
      { id: "Charon", label: "Charon", tone: "Calm, deep, composed" },
      { id: "Fenrir", label: "Fenrir", tone: "Direct, confident, resonant" },
      { id: "Puck", label: "Puck", tone: "Warm, upbeat, conversational" },
      { id: "Kore", label: "Kore", tone: "Clear, crisp, articulate" },
      { id: "Zephyr", label: "Zephyr", tone: "Smooth, steady, natural" },
    ],
  });
});

app.get("/api/companion/:filename", (req: Request, res: Response) => {
  const name = String(req.params.filename ?? "");
  const file = Object.prototype.hasOwnProperty.call(COMPANION_FILES, name)
    ? COMPANION_FILES[name]
    : undefined;
  if (!file) {
    res.status(404).json({ error: "Companion file not found." });
    return;
  }
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
  res.send(file.content);
});

app.post("/api/chat", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.",
    });
    return;
  }

  const body = req.body ?? {};
  const messages: IncomingMessage[] = Array.isArray(body.messages) ? body.messages : [];
  const mode: "chat" | "builder" = body.mode === "builder" ? "builder" : "chat";
  const model = sanitizeModel(typeof body.model === "string" ? body.model : undefined);
  const thinkingLevel =
    body.thinkingLevel === "minimal" ||
    body.thinkingLevel === "low" ||
    body.thinkingLevel === "medium" ||
    body.thinkingLevel === "high"
      ? body.thinkingLevel
      : undefined;
  const enableSearch = Boolean(body.enableSearch);
  const memories = Array.isArray(body.memories)
    ? body.memories
        .filter((m: unknown) => m && typeof m === "object")
        .map((m: Record<string, unknown>) => ({
          title: String(m.title ?? "").slice(0, 100),
          content: String(m.content ?? "").slice(0, 500),
          category: String(m.category ?? "General").slice(0, 40),
        }))
    : [];
  const attachments: IncomingAttachment[] = Array.isArray(body.attachments)
    ? body.attachments.slice(0, 4)
    : [];

  if (messages.length === 0) {
    res.status(400).json({ error: "At least one message is required." });
    return;
  }

  const lastMessage = messages[messages.length - 1];
  if (!lastMessage || typeof lastMessage.content !== "string" || !lastMessage.content.trim()) {
    res.status(400).json({ error: "The latest message cannot be empty." });
    return;
  }

  const systemInstruction = buildSpiderSystemInstruction(mode, memories, enableSearch);

  const history = messages.slice(-16, -1).map((m) => ({
    type: m.role === "assistant" ? ("model_output" as const) : ("user_input" as const),
    content: [{ type: "text" as const, text: String(m.content).slice(0, 8000) }],
  }));

  const currentContent: Array<Record<string, unknown>> = [];
  for (const att of attachments) {
    if (!att || typeof att.data !== "string" || !att.data) continue;
    if (att.kind === "image" && /^image\/(png|jpeg|webp|gif)$/.test(att.mimeType)) {
      currentContent.push({
        type: "image",
        mime_type: att.mimeType,
        data: att.data,
      });
    } else if (att.kind === "document" && att.mimeType === "application/pdf") {
      currentContent.push({
        type: "document",
        mime_type: "application/pdf",
        data: att.data,
      });
    } else if (att.kind === "text") {
      currentContent.push({
        type: "text",
        text: `[Attached file: ${String(att.name).slice(0, 80)}]\n${att.data.slice(0, 16000)}`,
      });
    }
  }
  currentContent.push({ type: "text", text: lastMessage.content.slice(0, 12000) });

  const inputPayload =
    history.length > 0
      ? [...history, { type: "user_input", content: currentContent }]
      : currentContent.length === 1
        ? lastMessage.content.slice(0, 12000)
        : [{ type: "user_input", content: currentContent }];

  const trimmedLatest = lastMessage.content.trim();
  const isSimpleMessage =
    mode === "chat" &&
    !enableSearch &&
    attachments.length === 0 &&
    trimmedLatest.length <= 160 &&
    !/\b(code|python|javascript|typescript|blender|bpy|algorithm|proof|architecture|debug|error|stack trace|sql|regex)\b/i.test(
      trimmedLatest
    );

  const effectiveModel = isSimpleMessage ? "gemini-3.5-flash-lite" : model;

  const generationConfig: Record<string, unknown> = {};
  if (isSimpleMessage) {
    generationConfig.thinking_level = "minimal";
  } else if (thinkingLevel) {
    if (effectiveModel === "gemini-3.5-flash-lite" && thinkingLevel === "minimal") {
      generationConfig.thinking_level = "minimal";
    } else if (effectiveModel === "gemini-helium") {
      generationConfig.thinking_level = thinkingLevel;
    } else if (thinkingLevel !== "minimal") {
      generationConfig.thinking_level = thinkingLevel;
    }
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const ai = getAiClient();
    const runStream = async (useSearch: boolean): Promise<{ hadText: boolean; sources: unknown[] }> => {
      const requestParams: Record<string, unknown> = {
        model: effectiveModel,
        input: inputPayload,
        system_instruction: systemInstruction,
        store: false,
        stream: true,
      };
      if (Object.keys(generationConfig).length > 0) {
        requestParams.generation_config = generationConfig;
      }
      if (useSearch) {
        requestParams.tools = [{ type: "google_search" }];
      }

      const stream = await ai.interactions.create(
        requestParams as unknown as Parameters<typeof ai.interactions.create>[0]
      );

      let hadText = false;
      const collectedSteps: unknown[] = [];
      for await (const event of stream as unknown as AsyncIterable<Record<string, unknown>>) {
        const eventType = String(event.event_type ?? "");
        if (eventType === "step.delta") {
          const delta = event.delta as Record<string, unknown> | undefined;
          if (delta?.type === "text" && typeof delta.text === "string" && delta.text) {
            hadText = true;
            sendEvent("delta", { text: delta.text });
          }
        } else if (eventType === "interaction.completed") {
          const interaction = event.interaction as Record<string, unknown> | undefined;
          if (interaction?.steps && Array.isArray(interaction.steps)) {
            collectedSteps.push(...interaction.steps);
          }
        } else if (eventType === "step.stop") {
          if (event.step) {
            collectedSteps.push(event.step);
          }
        }
      }
      return { hadText, sources: extractCitations(collectedSteps) };
    };

    let result: { hadText: boolean; sources: unknown[] };
    let searchFallback = false;
    try {
      result = await runStream(enableSearch);
    } catch (firstErr) {
      const formatted = formatGeminiError(firstErr);
      if (enableSearch && (formatted.status === 429 || formatted.status === 403 || formatted.status === 400)) {
        searchFallback = true;
        result = await runStream(false);
      } else {
        throw firstErr;
      }
    }

    sendEvent("done", { model: effectiveModel, mode, sources: result.sources, searchFallback });
    res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    sendEvent("error", { message: formatted.message, status: formatted.status });
    res.end();
  }
});

app.post("/api/tts", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server.",
    });
    return;
  }

  const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!rawText) {
    res.status(400).json({ error: "Text is required for speech synthesis." });
    return;
  }

  // Strip fenced code blocks and markdown markers for clean natural spoken output
  const cleanText = rawText
    .replace(/```[\s\S]*?```/g, " I've placed the code block in the chat panel for you. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^#+\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1400);

  if (!cleanText) {
    res.status(400).json({ error: "No speakable text found." });
    return;
  }

  const voice = sanitizeVoice(typeof req.body?.voice === "string" ? req.body.voice : undefined);
  const style =
    typeof req.body?.style === "string" && req.body.style.trim()
      ? req.body.style.trim().slice(0, 160)
      : "Calm, intelligent, warm, natural personal AI assistant with crisp articulation and balanced pacing";

  try {
    const audioAi = getAudioAiClient();
    const interaction = await withRetry(() =>
      audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: cleanText,
            annotations: [
              {
                type: "speech_metadata",
                style,
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: "en-US",
              voice,
            },
          ],
        },
        store: false,
      })
    );

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: "Speech synthesis returned no audio data." });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
      voice,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/transcribe", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: "Gemini API key is not configured on the server." });
    return;
  }
  const data = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64 : "";
  const mimeType =
    typeof req.body?.mimeType === "string" && req.body.mimeType.startsWith("audio/")
      ? req.body.mimeType
      : "audio/webm";

  if (!data) {
    res.status(400).json({ error: "Audio payload is required." });
    return;
  }

  try {
    const audioAi = getAudioAiClient();
    const interaction = await audioAi.interactions.create({
      model: "gemini-3.5-transcribe",
      input: [
        { type: "audio", data, mime_type: mimeType },
        { type: "text", text: "Transcribe this audio accurately with proper punctuation." },
      ],
      store: false,
    });
    res.json({ text: interaction.output_text?.trim() ?? "" });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/research", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: "Gemini API key is not configured on the server." });
    return;
  }
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!query) {
    res.status(400).json({ error: "A research query is required." });
    return;
  }

  const tools: Array<Record<string, unknown>> = [{ type: "google_search" }];
  let prompt = query.slice(0, 2000);
  if (url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        tools.push({ type: "url_context" });
        prompt = `${prompt}\n\nFocus analysis on this reference page if accessible: ${parsed.toString()}`;
      }
    } catch {
      // ignore invalid optional URL
    }
  }

  try {
    const ai = getAiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: sanitizeModel(req.body?.model),
        input: prompt,
        system_instruction:
          "You are SPIDER V10 Research Module. Provide a structured, accurate research brief based strictly on grounded search results. Include key findings, trade-offs, and a concise summary. Do not invent citations.",
        tools: tools as unknown as Parameters<typeof ai.interactions.create>[0]["tools"],
        store: false,
      })
    );

    const sources = extractCitations(interaction.steps);
    res.json({
      summary: interaction.output_text ?? "",
      sources,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/builder/generate", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: "Gemini API key is not configured on the server." });
    return;
  }
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const blenderVersion = typeof req.body?.blenderVersion === "string" ? req.body.blenderVersion : "4.2";
  if (!prompt) {
    res.status(400).json({ error: "Describe the 3D scene or Blender task." });
    return;
  }

  try {
    const ai = getAiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: sanitizeModel(req.body?.model),
        input: `Target Blender version: ${blenderVersion}.\nTask: ${prompt.slice(0, 3000)}`,
        system_instruction:
          "You are SPIDER V10 Builder Mode engineer specializing in Blender Python (bpy). Generate a clean, complete, safe, immediately runnable bpy script that creates real geometry, PBR materials, studio lighting, camera, and animation keyframes if requested. Guard Principled BSDF input names across Blender 3.6 and 4.x. Return strictly valid JSON matching the requested schema.",
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              summary: { type: "string" },
              filename: { type: "string" },
              objects: { type: "array", items: { type: "string" } },
              steps: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    step: { type: "string" },
                    detail: { type: "string" },
                  },
                  required: ["step", "detail"],
                },
              },
              pythonScript: { type: "string" },
              renderNotes: { type: "string" },
            },
            required: ["title", "summary", "filename", "objects", "steps", "pythonScript", "renderNotes"],
          },
        },
        store: false,
      })
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/tasks/plan", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: "Gemini API key is not configured on the server." });
    return;
  }
  const goal = typeof req.body?.goal === "string" ? req.body.goal.trim() : "";
  if (!goal) {
    res.status(400).json({ error: "A task goal is required." });
    return;
  }

  try {
    const ai = getAiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: sanitizeModel(req.body?.model),
        input: `Break down this user request into an executable SPIDER V10 task plan: ${goal.slice(0, 2000)}`,
        system_instruction:
          "You are the SPIDER V10 Task Orchestrator. Decompose user goals into concrete, honest steps. Mark any step that opens apps, modifies/deletes files, sends messages, installs packages, or runs Windows automation as requiresApproval=true. Never claim execution has already happened.",
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              objective: { type: "string" },
              riskLevel: { type: "string" },
              steps: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    tool: { type: "string" },
                    detail: { type: "string" },
                    requiresApproval: { type: "boolean" },
                  },
                  required: ["label", "tool", "detail", "requiresApproval"],
                },
              },
            },
            required: ["title", "objective", "riskLevel", "steps"],
          },
        },
        store: false,
      })
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/studio/prompt", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: "Gemini API key is not configured on the server." });
    return;
  }
  const concept = typeof req.body?.concept === "string" ? req.body.concept.trim() : "";
  const mediaType = req.body?.mediaType === "video" ? "video" : "image";
  if (!concept) {
    res.status(400).json({ error: "Enter a creative concept." });
    return;
  }

  try {
    const ai = getAiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: sanitizeModel(req.body?.model),
        input: `Media type: ${mediaType}\nConcept: ${concept.slice(0, 2000)}`,
        system_instruction:
          "You are SPIDER V10 Creative Studio prompt director. Craft production-ready visual prompts for image or video generation pipelines, specifying composition, lighting, camera movement/lens, materials, color palette, and negative constraints. Return JSON.",
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              primaryPrompt: { type: "string" },
              negativePrompt: { type: "string" },
              cameraAndLighting: { type: "string" },
              aspectRatio: { type: "string" },
              styleNotes: { type: "array", items: { type: "string" } },
            },
            required: ["title", "primaryPrompt", "negativePrompt", "cameraAndLighting", "aspectRatio", "styleNotes"],
          },
        },
        store: false,
      })
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const ALLOWED_IMAGE_ASPECT_RATIOS = new Set([
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
]);

const ALLOWED_IMAGE_SIZES = new Set(["1K", "2K", "4K"]);
const ALLOWED_VIDEO_ASPECT_RATIOS = new Set(["16:9", "9:16"]);
const ALLOWED_VIDEO_RESOLUTIONS = new Set(["360p", "720p", "1080p"]);

app.post("/api/studio/image", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.",
    });
    return;
  }

  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  if (!prompt) {
    res.status(400).json({ error: "Enter a prompt to generate an image." });
    return;
  }

  const quality = req.body?.quality === "hd" ? "hd" : "standard";
  const model = quality === "hd" ? "gemini-nano-banana-3" : "gemini-3.1-flash-lite-image";
  const aspectRatio =
    typeof req.body?.aspectRatio === "string" && ALLOWED_IMAGE_ASPECT_RATIOS.has(req.body.aspectRatio)
      ? req.body.aspectRatio
      : "1:1";
  const imageSize =
    quality === "hd" &&
    typeof req.body?.imageSize === "string" &&
    ALLOWED_IMAGE_SIZES.has(req.body.imageSize)
      ? req.body.imageSize
      : quality === "hd"
        ? "1K"
        : undefined;

  const refImage = req.body?.referenceImage as { data?: string; mimeType?: string } | undefined;
  const hasRefImage =
    Boolean(refImage?.data) &&
    typeof refImage?.mimeType === "string" &&
    /^image\/(png|jpeg|webp)$/.test(refImage.mimeType);

  const inputPayload = hasRefImage
    ? [
        {
          type: "image" as const,
          data: String(refImage?.data),
          mime_type: String(refImage?.mimeType),
        },
        {
          type: "text" as const,
          text: prompt.slice(0, 3000),
        },
      ]
    : prompt.slice(0, 3000);

  const responseFormat: Record<string, unknown> = {
    type: "image",
    aspect_ratio: aspectRatio,
  };
  if (imageSize) {
    responseFormat.image_size = imageSize;
  }

  try {
    const ai = getAiClient();
    const interaction = await withRetry(
      () =>
        ai.interactions.create({
          model,
          input: inputPayload,
          response_format: responseFormat as unknown as Parameters<
            typeof ai.interactions.create
          >[0]["response_format"],
          store: false,
        }),
      1
    );

    let imageData = interaction.output_image?.data;
    let mimeType = interaction.output_image?.mime_type || "image/png";

    if (!imageData && Array.isArray(interaction.steps)) {
      for (const step of interaction.steps) {
        if (step && typeof step === "object" && (step as { type?: string }).type === "model_output") {
          const content = (step as { content?: unknown[] }).content;
          if (!Array.isArray(content)) continue;
          for (const block of content) {
            if (
              block &&
              typeof block === "object" &&
              (block as { type?: string }).type === "image" &&
              (block as { data?: string }).data
            ) {
              imageData = String((block as { data: string }).data);
              mimeType = String((block as { mime_type?: string }).mime_type || "image/png");
            }
          }
        }
      }
    }

    if (!imageData) {
      res.status(502).json({
        error: `Image generation returned no image output (status: ${interaction.status ?? "unknown"}).`,
      });
      return;
    }

    res.json({
      imageBase64: imageData,
      mimeType,
      model,
      aspectRatio,
      imageSize: imageSize ?? null,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    const needsPaid = formatted.status === 403 || formatted.status === 429;
    res.status(formatted.status).json({
      error: needsPaid
        ? `${formatted.message} Image generation requires a billing-enabled Gemini API key.`
        : formatted.message,
      needsPaidKey: needsPaid,
    });
  }
});

app.post("/api/studio/video", async (req: Request, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.",
    });
    return;
  }

  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  if (!prompt) {
    res.status(400).json({ error: "Enter a prompt to generate a video." });
    return;
  }

  const aspectRatio =
    typeof req.body?.aspectRatio === "string" && ALLOWED_VIDEO_ASPECT_RATIOS.has(req.body.aspectRatio)
      ? req.body.aspectRatio
      : "16:9";
  const resolution =
    typeof req.body?.resolution === "string" && ALLOWED_VIDEO_RESOLUTIONS.has(req.body.resolution)
      ? req.body.resolution
      : "720p";
  const rawDuration = Number(String(req.body?.duration ?? "5").replace(/s$/i, ""));
  const clampedSeconds = Number.isFinite(rawDuration)
    ? Math.max(3, Math.min(15, Math.round(rawDuration)))
    : 5;
  const duration = `${clampedSeconds}s`;

  const refImage = req.body?.referenceImage as { data?: string; mimeType?: string } | undefined;
  const hasRefImage =
    Boolean(refImage?.data) &&
    typeof refImage?.mimeType === "string" &&
    /^image\/(png|jpeg|webp)$/.test(refImage.mimeType);

  const inputPayload = hasRefImage
    ? [
        {
          type: "image" as const,
          data: String(refImage?.data),
          mime_type: String(refImage?.mimeType),
        },
        {
          type: "text" as const,
          text: prompt.slice(0, 3000),
        },
      ]
    : prompt.slice(0, 3000);

  try {
    const mediaBetaAi = getMediaBetaAiClient();
    const interaction = await mediaBetaAi.interactions.create(
      {
        model: "gemini-omni-1.2-flash",
        input: inputPayload,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: "video",
          aspect_ratio: aspectRatio,
          duration,
          resolution,
        } as unknown as Parameters<typeof mediaBetaAi.interactions.create>[0]["response_format"],
      },
      { timeout: 300_000 }
    );

    const videoPart = interaction.output_video;
    let videoBuffer: Buffer | null = null;
    const videoMime = videoPart?.mime_type || "video/mp4";

    if (videoPart?.data) {
      videoBuffer = Buffer.from(videoPart.data, "base64");
    } else if (videoPart?.uri) {
      const parsedUri = new URL(videoPart.uri);
      if (
        parsedUri.protocol !== "https:" ||
        parsedUri.hostname !== "generativelanguage.googleapis.com"
      ) {
        res.status(502).json({
          error: `Unexpected video output host: ${parsedUri.origin}`,
        });
        return;
      }
      const upstream = await fetch(parsedUri, {
        headers: { "x-goog-api-key": process.env.GEMINI_API_KEY?.trim() ?? "" },
      });
      if (!upstream.ok) {
        res.status(502).json({
          error: `Video download failed: HTTP ${upstream.status}`,
        });
        return;
      }
      videoBuffer = Buffer.from(await upstream.arrayBuffer());
    }

    if (!videoBuffer || videoBuffer.length === 0) {
      res.status(502).json({
        error: `No video output returned (status: ${interaction.status ?? "unknown"}).`,
      });
      return;
    }

    res.setHeader("Content-Type", videoMime);
    res.setHeader("Content-Length", String(videoBuffer.length));
    res.setHeader("X-Spider-Model", "gemini-omni-1.2-flash");
    res.send(videoBuffer);
  } catch (err) {
    const formatted = formatGeminiError(err);
    const needsPaid = formatted.status === 403 || formatted.status === 429;
    res.status(formatted.status).json({
      error: needsPaid
        ? `${formatted.message} Video generation (gemini-omni-1.2-flash) requires a billing-enabled Gemini API key.`
        : formatted.message,
      needsPaidKey: needsPaid,
    });
  }
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === "production";
  if (!isProduction) {
    app.get("/@vite/client", (_req: Request, res: Response) => {
      res.type("application/javascript");
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== "." && url[0] !== "/")) return url;
  const idx = url.indexOf("?");
  if (idx === -1) return url + "?" + queryToInject;
  return url.slice(0, idx) + "?" + queryToInject + "&" + url.slice(idx + 1);
}
export class ErrorOverlay {}
`);
    });
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SPIDER V10 server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start SPIDER V10 server:", err);
  process.exit(1);
});
