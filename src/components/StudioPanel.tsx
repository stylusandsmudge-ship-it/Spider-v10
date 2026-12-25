import React, { useRef, useState } from "react";
import {
  Check,
  Clapperboard,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { ReactorState, SpiderSettings } from "../types/spider";
import { triggerBlobDownload } from "./animator/exporters";

interface StudioBlueprint {
  id: string;
  mediaType: "image" | "video";
  concept: string;
  title: string;
  primaryPrompt: string;
  negativePrompt: string;
  cameraAndLighting: string;
  aspectRatio: string;
  styleNotes: string[];
  createdAt: number;
}

interface GeneratedImage {
  id: string;
  prompt: string;
  dataUrl: string;
  base64: string;
  mimeType: string;
  model: string;
  aspectRatio: string;
  imageSize: string | null;
  createdAt: number;
}

interface GeneratedVideo {
  id: string;
  prompt: string;
  blobUrl: string;
  blob: Blob;
  aspectRatio: string;
  duration: string;
  resolution: string;
  createdAt: number;
}

interface RefImage {
  name: string;
  mimeType: string;
  base64: string;
  previewUrl: string;
}

interface StudioPanelProps {
  settings: SpiderSettings;
  online: boolean;
  accentHex: string;
  onReactorState: (state: ReactorState) => void;
  onOpenAnimator?: () => void;
}

type StudioTab = "image" | "video" | "prompts";

const IMAGE_ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "21:9"];
const VIDEO_ASPECT_RATIOS = ["16:9", "9:16"];
const VIDEO_DURATIONS = ["3s", "5s", "8s", "10s", "15s"];
const VIDEO_RESOLUTIONS = ["360p", "720p", "1080p"];

function readFileAsBase64(file: File): Promise<RefImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      if (idx === -1) return reject(new Error("Invalid image file."));
      resolve({
        name: file.name,
        mimeType: file.type || "image/png",
        base64: result.slice(idx + 1),
        previewUrl: result,
      });
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = atob(base64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mimeType });
}

export const StudioPanel: React.FC<StudioPanelProps> = ({
  settings,
  online,
  accentHex,
  onReactorState,
  onOpenAnimator,
}) => {
  const [tab, setTab] = useState<StudioTab>("prompts");

  // Image Generator state
  const [imgPrompt, setImgPrompt] = useState("");
  const [imgAspect, setImgAspect] = useState("1:1");
  const [imgQuality, setImgQuality] = useState<"standard" | "hd">("standard");
  const [imgSize, setImgSize] = useState<"1K" | "2K" | "4K">("1K");
  const [imgRef, setImgRef] = useState<RefImage | null>(null);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [images, setImages] = useState<GeneratedImage[]>([]);
  const [lightboxImg, setLightboxImg] = useState<GeneratedImage | null>(null);
  const imgFileRef = useRef<HTMLInputElement | null>(null);

  // Video Generator state
  const [vidPrompt, setVidPrompt] = useState("");
  const [vidAspect, setVidAspect] = useState("16:9");
  const [vidDuration, setVidDuration] = useState("5s");
  const [vidResolution, setVidResolution] = useState("720p");
  const [vidRef, setVidRef] = useState<RefImage | null>(null);
  const [vidLoading, setVidLoading] = useState(false);
  const [vidError, setVidError] = useState<string | null>(null);
  const [videos, setVideos] = useState<GeneratedVideo[]>([]);
  const vidFileRef = useRef<HTMLInputElement | null>(null);

  // Prompt Engineer state
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [concept, setConcept] = useState("");
  const [promptLoading, setPromptLoading] = useState(false);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [history, setHistory] = useState<StudioBlueprint[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imgPrompt.trim() || imgLoading) return;
    if (!online) {
      setImgError("Connect to the internet to generate images.");
      return;
    }

    setImgLoading(true);
    setImgError(null);
    onReactorState("thinking");

    try {
      const res = await fetch("/api/studio/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: imgPrompt.trim(),
          aspectRatio: imgAspect,
          quality: imgQuality,
          imageSize: imgQuality === "hd" ? imgSize : undefined,
          referenceImage: imgRef ? { data: imgRef.base64, mimeType: imgRef.mimeType } : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Image generation failed.");

      const mimeType = String(data.mimeType || "image/png");
      const base64 = String(data.imageBase64 || "");
      const created: GeneratedImage = {
        id: crypto.randomUUID(),
        prompt: imgPrompt.trim(),
        dataUrl: `data:${mimeType};base64,${base64}`,
        base64,
        mimeType,
        model: String(data.model || "gemini-3.1-flash-lite-image"),
        aspectRatio: String(data.aspectRatio || imgAspect),
        imageSize: data.imageSize ? String(data.imageSize) : null,
        createdAt: Date.now(),
      };
      setImages((prev) => [created, ...prev]);
      onReactorState("listening");
    } catch (err) {
      setImgError(err instanceof Error ? err.message : "Could not generate image.");
      onReactorState("error");
    } finally {
      setImgLoading(false);
    }
  };

  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vidPrompt.trim() || vidLoading) return;
    if (!online) {
      setVidError("Connect to the internet to generate videos.");
      return;
    }

    setVidLoading(true);
    setVidError(null);
    onReactorState("thinking");

    try {
      const res = await fetch("/api/studio/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: vidPrompt.trim(),
          aspectRatio: vidAspect,
          duration: vidDuration,
          resolution: vidResolution,
          referenceImage: vidRef ? { data: vidRef.base64, mimeType: vidRef.mimeType } : undefined,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Video generation failed (${res.status}).`);
      }

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      setVideos((prev) => [
        {
          id: crypto.randomUUID(),
          prompt: vidPrompt.trim(),
          blobUrl,
          blob,
          aspectRatio: vidAspect,
          duration: vidDuration,
          resolution: vidResolution,
          createdAt: Date.now(),
        },
        ...prev,
      ]);
      onReactorState("listening");
    } catch (err) {
      setVidError(err instanceof Error ? err.message : "Could not generate video.");
      onReactorState("error");
    } finally {
      setVidLoading(false);
    }
  };

  const handleGeneratePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concept.trim() || promptLoading) return;
    if (!online) {
      setPromptError("Connect to the internet to craft creative prompts with Gemini.");
      return;
    }

    setPromptLoading(true);
    setPromptError(null);
    onReactorState("thinking");

    try {
      const res = await fetch("/api/studio/prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concept: concept.trim(),
          mediaType,
          model: settings.model,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Prompt generation failed.");

      setHistory((prev) => [
        {
          id: crypto.randomUUID(),
          mediaType,
          concept: concept.trim(),
          title: String(data.title || "Creative Blueprint"),
          primaryPrompt: String(data.primaryPrompt || ""),
          negativePrompt: String(data.negativePrompt || ""),
          cameraAndLighting: String(data.cameraAndLighting || ""),
          aspectRatio: String(data.aspectRatio || "16:9"),
          styleNotes: Array.isArray(data.styleNotes) ? data.styleNotes.map(String) : [],
          createdAt: Date.now(),
        },
        ...prev,
      ]);
      setConcept("");
      onReactorState("listening");
    } catch (err) {
      setPromptError(err instanceof Error ? err.message : "Could not generate creative prompt.");
      onReactorState("error");
    } finally {
      setPromptLoading(false);
    }
  };

  const handleSendImageToVideo = (img: GeneratedImage) => {
    setVidRef({
      name: `spider_frame_${img.id.slice(0, 6)}.png`,
      mimeType: img.mimeType,
      base64: img.base64,
      previewUrl: img.dataUrl,
    });
    if (!vidPrompt.trim()) setVidPrompt(img.prompt);
    setTab("video");
  };

  const copyPrompt = async (item: StudioBlueprint) => {
    try {
      await navigator.clipboard.writeText(item.primaryPrompt);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="spider-fade-in flex h-full flex-col gap-5 overflow-y-auto spider-scrollbar p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
            Creative Studio
          </h2>
          <p className="mt-1 text-sm text-[#8E95A4]">
            Generate AI images, animate AI videos, craft prompt blueprints, or launch the 3D Animation Maker.
          </p>
        </div>
        {onOpenAnimator && (
          <button
            type="button"
            onClick={onOpenAnimator}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#121620] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-white/30"
          >
            <Clapperboard className="h-4 w-4" style={{ color: accentHex }} />
            Open 3D Animation Maker
          </button>
        )}
      </div>

      {/* Studio Tabs */}
      <div className="flex w-fit flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#08090C] p-1">
        {(
          [
            { id: "image", label: "Image Generator", icon: ImageIcon },
            { id: "video", label: "Video Generator", icon: Film },
            { id: "prompts", label: "Prompt Blueprints", icon: Sparkles },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === id ? "bg-white/12 text-white" : "text-[#8E95A4] hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5" style={tab === id ? { color: accentHex } : undefined} />
            {label}
          </button>
        ))}
      </div>

      {/* IMAGE GENERATOR TAB */}
      {tab === "image" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-950/20 px-4 py-3 text-xs text-amber-100">
            <p>
              Live AI image rendering (<span className="font-mono">gemini-3.1-flash-lite-image</span> /{" "}
              <span className="font-mono">gemini-nano-banana-3</span>) requires a billing-enabled API key in{" "}
              <span className="font-semibold">Settings &gt; Secrets</span>. Use{" "}
              <button
                type="button"
                onClick={() => setTab("prompts")}
                className="underline decoration-amber-300/60 underline-offset-2 hover:text-white"
              >
                Prompt Blueprints
              </button>{" "}
              or the 3D Animation Maker right now at no cost.
            </p>
            {onOpenAnimator && (
              <button
                type="button"
                onClick={onOpenAnimator}
                className="shrink-0 rounded-md border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-amber-500/25"
              >
                Open 3D Animate
              </button>
            )}
          </div>

          <form onSubmit={handleGenerateImage} className="spider-panel space-y-4 rounded-xl p-4 sm:p-5">
            <textarea
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              placeholder="Describe the image to create (e.g. Futuristic red arc reactor hovering in a dark glass laboratory, volumetric rim lighting, ultra detailed)..."
              rows={3}
              className="w-full resize-none rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2.5 text-sm text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[#8E95A4]">Aspect:</span>
                {IMAGE_ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setImgAspect(ar)}
                    className={`rounded border px-2 py-1 font-mono text-[11px] ${
                      imgAspect === ar
                        ? "border-white/40 bg-white/12 text-white"
                        : "border-white/10 bg-[#08090C] text-[#8E95A4] hover:text-white"
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[#8E95A4]">Engine:</span>
                <button
                  type="button"
                  onClick={() => setImgQuality("standard")}
                  className={`rounded border px-2.5 py-1 text-[11px] ${
                    imgQuality === "standard"
                      ? "border-white/40 bg-white/12 text-white"
                      : "border-white/10 bg-[#08090C] text-[#8E95A4]"
                  }`}
                >
                  Fast (Flash Lite)
                </button>
                <button
                  type="button"
                  onClick={() => setImgQuality("hd")}
                  className={`rounded border px-2.5 py-1 text-[11px] ${
                    imgQuality === "hd"
                      ? "border-white/40 bg-white/12 text-white"
                      : "border-white/10 bg-[#08090C] text-[#8E95A4]"
                  }`}
                >
                  HD (Nano Banana 3)
                </button>
              </div>

              {imgQuality === "hd" && (
                <select
                  value={imgSize}
                  onChange={(e) => setImgSize(e.target.value as "1K" | "2K" | "4K")}
                  className="rounded border border-white/15 bg-[#08090C] px-2 py-1 text-[11px] text-white"
                >
                  <option value="1K">1K</option>
                  <option value="2K">2K</option>
                  <option value="4K">4K</option>
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <input
                  ref={imgFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      try {
                        setImgRef(await readFileAsBase64(f));
                      } catch {
                        setImgError("Could not read reference image.");
                      }
                    }
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => imgFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#08090C] px-3 py-1.5 text-xs text-[#C7CCD6] hover:border-white/25 hover:text-white"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {imgRef ? "Change Ref Image" : "Edit Reference Image"}
                </button>
                {imgRef && (
                  <div className="flex items-center gap-1.5 rounded border border-white/12 bg-[#08090C] px-2 py-1 text-[11px] text-[#E6E9EF]">
                    <img src={imgRef.previewUrl} alt="Ref" className="h-5 w-5 rounded object-cover" />
                    <span className="max-w-[120px] truncate">{imgRef.name}</span>
                    <button type="button" onClick={() => setImgRef(null)} className="text-[#8E95A4] hover:text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={imgLoading || !imgPrompt.trim()}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
                style={{ backgroundColor: accentHex }}
              >
                {imgLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {imgLoading ? "Rendering Image..." : imgRef ? "Edit Image" : "Generate Image"}
              </button>
            </div>

            {imgError && (
              <p className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                {imgError}
              </p>
            )}
          </form>

          {images.length === 0 ? (
            <div className="rounded-xl border border-white/8 bg-[#0D0F14] p-8 text-center text-sm text-[#8E95A4]">
              Generated images will appear here with instant PNG download and one-click video animation.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {images.map((img) => (
                <article key={img.id} className="spider-panel flex flex-col overflow-hidden rounded-xl">
                  <button
                    type="button"
                    onClick={() => setLightboxImg(img)}
                    className="relative aspect-square w-full overflow-hidden bg-black"
                  >
                    <img src={img.dataUrl} alt={img.prompt} className="h-full w-full object-cover" />
                  </button>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                    <div>
                      <p className="line-clamp-2 text-xs text-[#E6E9EF]">{img.prompt}</p>
                      <p className="mt-1 font-mono text-[10px] text-[#6B7280]">
                        {img.model} · {img.aspectRatio}
                        {img.imageSize ? ` · ${img.imageSize}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          triggerBlobDownload(
                            base64ToBlob(img.base64, img.mimeType),
                            `spider_image_${img.id.slice(0, 6)}.${img.mimeType.includes("jpeg") ? "jpg" : "png"}`
                          )
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-white/15 bg-[#121620] px-2.5 py-1.5 text-[11px] font-medium text-white hover:border-white/30"
                      >
                        <Download className="h-3 w-3" />
                        Download
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendImageToVideo(img)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-white/15 bg-[#121620] px-2.5 py-1.5 text-[11px] font-medium text-white hover:border-white/30"
                      >
                        <Film className="h-3 w-3" />
                        Animate
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIDEO GENERATOR TAB */}
      {tab === "video" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-950/20 px-4 py-3 text-xs text-amber-100">
            <p>
              Live AI video generation (<span className="font-mono">gemini-omni-1.2-flash</span>) requires a billing-enabled API key in{" "}
              <span className="font-semibold">Settings &gt; Secrets</span>. For free animated video exports directly in your browser, use{" "}
              <span className="font-semibold">3D Animate</span> (exports real WebM video &amp; Blender <span className="font-mono">.py</span>).
            </p>
            {onOpenAnimator && (
              <button
                type="button"
                onClick={onOpenAnimator}
                className="shrink-0 rounded-md border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-amber-500/25"
              >
                Open 3D Animate
              </button>
            )}
          </div>

          <form onSubmit={handleGenerateVideo} className="spider-panel space-y-4 rounded-xl p-4 sm:p-5">
            <textarea
              value={vidPrompt}
              onChange={(e) => setVidPrompt(e.target.value)}
              placeholder="Describe the video scene and camera motion (e.g. Smooth cinematic orbit around a glowing metallic spider reactor as sparks drift slowly in zero gravity)..."
              rows={3}
              className="w-full resize-none rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2.5 text-sm text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[#8E95A4]">Aspect:</span>
                {VIDEO_ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setVidAspect(ar)}
                    className={`rounded border px-2 py-1 font-mono text-[11px] ${
                      vidAspect === ar
                        ? "border-white/40 bg-white/12 text-white"
                        : "border-white/10 bg-[#08090C] text-[#8E95A4]"
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[#8E95A4]">Duration:</span>
                <select
                  value={vidDuration}
                  onChange={(e) => setVidDuration(e.target.value)}
                  className="rounded border border-white/15 bg-[#08090C] px-2 py-1 text-[11px] text-white"
                >
                  {VIDEO_DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[#8E95A4]">Resolution:</span>
                <select
                  value={vidResolution}
                  onChange={(e) => setVidResolution(e.target.value)}
                  className="rounded border border-white/15 bg-[#08090C] px-2 py-1 text-[11px] text-white"
                >
                  {VIDEO_RESOLUTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <input
                  ref={vidFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      try {
                        setVidRef(await readFileAsBase64(f));
                      } catch {
                        setVidError("Could not read starting frame image.");
                      }
                    }
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => vidFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#08090C] px-3 py-1.5 text-xs text-[#C7CCD6] hover:border-white/25 hover:text-white"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {vidRef ? "Change Start Frame" : "Animate From Image"}
                </button>
                {vidRef && (
                  <div className="flex items-center gap-1.5 rounded border border-white/12 bg-[#08090C] px-2 py-1 text-[11px] text-[#E6E9EF]">
                    <img src={vidRef.previewUrl} alt="Start frame" className="h-5 w-5 rounded object-cover" />
                    <span className="max-w-[120px] truncate">{vidRef.name}</span>
                    <button type="button" onClick={() => setVidRef(null)} className="text-[#8E95A4] hover:text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={vidLoading || !vidPrompt.trim()}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
                style={{ backgroundColor: accentHex }}
              >
                {vidLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {vidLoading ? "Generating Video (may take ~1-2 min)..." : "Generate Video"}
              </button>
            </div>

            {vidError && (
              <p className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                {vidError}
              </p>
            )}
          </form>

          {videos.length === 0 ? (
            <div className="rounded-xl border border-white/8 bg-[#0D0F14] p-8 text-center text-sm text-[#8E95A4]">
              Generated videos (powered by <span className="font-mono text-white">gemini-omni-1.2-flash</span>) will play and download here.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {videos.map((vid) => (
                <article key={vid.id} className="spider-panel flex flex-col overflow-hidden rounded-xl">
                  <video
                    src={vid.blobUrl}
                    controls
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="aspect-video w-full bg-black object-contain"
                  />
                  <div className="flex items-start justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-xs text-[#E6E9EF]">{vid.prompt}</p>
                      <p className="mt-1 font-mono text-[10px] text-[#6B7280]">
                        gemini-omni-1.2-flash · {vid.aspectRatio} · {vid.duration} · {vid.resolution}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        triggerBlobDownload(vid.blob, `spider_video_${vid.id.slice(0, 6)}.mp4`)
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/15 bg-[#121620] px-3 py-1.5 text-[11px] font-medium text-white hover:border-white/30"
                    >
                      <Download className="h-3 w-3" />
                      Download MP4
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PROMPT BLUEPRINTS TAB */}
      {tab === "prompts" && (
        <div className="space-y-5">
          <form onSubmit={handleGeneratePrompt} className="spider-panel space-y-3 rounded-xl p-4">
            <div className="flex w-fit items-center gap-1 rounded-lg border border-white/10 bg-[#08090C] p-1">
              <button
                type="button"
                onClick={() => setMediaType("image")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  mediaType === "image" ? "bg-white/12 text-white" : "text-[#8E95A4] hover:text-white"
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Image Blueprint
              </button>
              <button
                type="button"
                onClick={() => setMediaType("video")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  mediaType === "video" ? "bg-white/12 text-white" : "text-[#8E95A4] hover:text-white"
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                Video Blueprint
              </button>
            </div>

            <textarea
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Describe your scene, subject, motion, mood, or visual reference..."
              rows={3}
              className="w-full resize-none rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2.5 text-sm text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={promptLoading || !concept.trim()}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
                style={{ backgroundColor: accentHex }}
              >
                {promptLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Engineer Prompt
              </button>
            </div>
            {promptError && <p className="text-xs text-red-400">{promptError}</p>}
          </form>

          {history.length === 0 ? (
            <div className="rounded-xl border border-white/8 bg-[#0D0F14] p-8 text-center text-sm text-[#8E95A4]">
              Engineered prompt blueprints and camera direction notes will be stored here.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {history.map((item) => (
                <article key={item.id} className="spider-panel flex flex-col gap-3 rounded-xl p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-white">{item.title}</h3>
                      <p className="text-xs text-[#5D6472]">
                        {item.mediaType === "video" ? "Video Prompt" : "Image Prompt"} · {item.aspectRatio}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (item.mediaType === "video") {
                            setVidPrompt(item.primaryPrompt);
                            setTab("video");
                          } else {
                            setImgPrompt(item.primaryPrompt);
                            setTab("image");
                          }
                        }}
                        className="rounded border border-white/12 px-2.5 py-1 text-xs text-white hover:border-white/25"
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        onClick={() => copyPrompt(item)}
                        className="inline-flex items-center gap-1 rounded border border-white/12 px-2.5 py-1 text-xs text-[#D4D8E0] hover:border-white/25"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedId === item.id ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                  <p className="rounded-lg bg-[#08090C] p-3 text-xs leading-relaxed text-[#E6E9EF]">
                    {item.primaryPrompt}
                  </p>
                  <div className="space-y-1 text-xs text-[#8E95A4]">
                    <p>
                      <span className="text-[#C7CCD6]">Camera & Lighting:</span> {item.cameraAndLighting}
                    </p>
                    <p>
                      <span className="text-[#C7CCD6]">Avoid:</span> {item.negativePrompt}
                    </p>
                  </div>
                  {item.styleNotes.length > 0 && (
                    <p className="border-t border-white/8 pt-2 text-xs text-[#7F8694]">
                      {item.styleNotes.join(" · ")}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4"
          onClick={() => setLightboxImg(null)}
        >
          <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute -top-10 right-0 rounded-full border border-white/20 bg-black/70 p-1.5 text-white hover:border-white/40"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxImg.dataUrl}
              alt={lightboxImg.prompt}
              className="max-h-[82vh] rounded-xl object-contain"
            />
            <p className="mt-2 text-center text-xs text-[#C7CCD6]">{lightboxImg.prompt}</p>
          </div>
        </div>
      )}
    </div>
  );
};
