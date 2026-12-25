import type { HardwareProfile } from "../types/spider";

export async function detectHardware(): Promise<HardwareProfile> {
  const cpuCores = navigator.hardwareConcurrency || 4;
  const navWithMem = navigator as Navigator & { deviceMemory?: number };
  const ramGb = typeof navWithMem.deviceMemory === "number" ? navWithMem.deviceMemory : null;

  let webgl2 = false;
  let gpuRenderer = "Unavailable";
  let isSoftwareGl = true;

  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (gl) {
      webgl2 = true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      gpuRenderer = String(gl.getParameter(param) || "Standard WebGL2 GPU");
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    gpuRenderer = "WebGL probe blocked";
    isSoftwareGl = true;
  }

  let storageQuotaGb: number | null = null;
  let storageUsageMb: number | null = null;
  if (navigator.storage && typeof navigator.storage.estimate === "function") {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === "number") {
        storageQuotaGb = Math.round((est.quota / 1024 ** 3) * 10) / 10;
      }
      if (typeof est.usage === "number") {
        storageUsageMb = Math.round((est.usage / 1024 ** 2) * 10) / 10;
      }
    } catch {
      // ignore storage API errors
    }
  }

  let recommendedTier: HardwareProfile["recommendedTier"] = "Balanced";
  if (!webgl2 || isSoftwareGl) {
    recommendedTier = "Eco Software Fallback";
  } else if (cpuCores >= 8 && (ramGb === null || ramGb >= 8)) {
    recommendedTier = "Ultra GPU";
  }

  return {
    cpuCores,
    ramGb,
    gpuRenderer,
    webgl2,
    isSoftwareGl,
    storageQuotaGb,
    storageUsageMb,
    recommendedTier,
    platform: navigator.platform || "Desktop Browser",
    online: navigator.onLine,
  };
}

export function detectSoftwareWebGLSync(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}
