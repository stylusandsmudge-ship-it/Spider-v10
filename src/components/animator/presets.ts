import type { AnimProject, SceneObject } from "./types";

function kf(
  time: number,
  position: [number, number, number],
  rotation: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
  easing: "linear" | "easeIn" | "easeOut" | "easeInOut" | "bounce" = "easeInOut"
) {
  return {
    id: crypto.randomUUID(),
    time,
    position,
    rotation,
    scale,
    easing,
  };
}

export function createPresetProject(presetId: string): AnimProject {
  const now = Date.now();
  switch (presetId) {
    case "drone-flight":
      return {
        id: crypto.randomUUID(),
        name: "Hover Drone Flight",
        duration: 6,
        fps: 30,
        lighting: "dark-lab",
        updatedAt: now,
        objects: [
          {
            id: "pad-1",
            name: "Launch Pad",
            kind: "platform",
            color: "#334155",
            metalness: 0.72,
            roughness: 0.35,
            emissive: "#38bdf8",
            emissiveIntensity: 1.4,
            visible: true,
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            keyframes: [],
          },
          {
            id: "drone-1",
            name: "Recon Drone",
            kind: "drone",
            color: "#cbd5e1",
            metalness: 0.78,
            roughness: 0.28,
            emissive: "#38bdf8",
            emissiveIntensity: 1.9,
            visible: true,
            position: [0, 0.36, 0],
            rotation: [0, 0, 0],
            scale: [1.1, 1.1, 1.1],
            keyframes: [
              kf(0, [0, 0.36, 0], [0, 0, 0], [1.1, 1.1, 1.1], "easeOut"),
              kf(1.5, [0, 2.1, 0], [0, 45, 8], [1.1, 1.1, 1.1], "easeInOut"),
              kf(3.0, [2.1, 2.5, -1.2], [10, 140, -12], [1.1, 1.1, 1.1], "easeInOut"),
              kf(4.5, [-1.9, 2.0, 1.2], [-8, 280, 10], [1.1, 1.1, 1.1], "easeInOut"),
              kf(6.0, [0, 0.36, 0], [0, 360, 0], [1.1, 1.1, 1.1], "easeInOut"),
            ],
          },
        ],
      };

    case "orbital-sats":
      return {
        id: crypto.randomUUID(),
        name: "Orbital Satellites",
        duration: 6,
        fps: 30,
        lighting: "cyber-red",
        updatedAt: now,
        objects: [
          {
            id: "core-1",
            name: "Central Reactor",
            kind: "reactor",
            color: "#94a3b8",
            metalness: 0.9,
            roughness: 0.22,
            emissive: "#e62429",
            emissiveIntensity: 2.0,
            visible: true,
            position: [0, 1.1, 0],
            rotation: [0, 0, 0],
            scale: [1.05, 1.05, 1.05],
            keyframes: [
              kf(0, [0, 1.1, 0], [0, 0, 0], [1.05, 1.05, 1.05], "linear"),
              kf(3, [0, 1.45, 0], [18, 180, 0], [1.12, 1.12, 1.12], "easeInOut"),
              kf(6, [0, 1.1, 0], [0, 360, 0], [1.05, 1.05, 1.05], "easeInOut"),
            ],
          },
          {
            id: "sat-1",
            name: "Alpha Satellite",
            kind: "satellite",
            color: "#cbd5e1",
            metalness: 0.85,
            roughness: 0.24,
            emissive: "#38bdf8",
            emissiveIntensity: 1.8,
            visible: true,
            position: [2.6, 1.6, 0],
            rotation: [0, 0, 12],
            scale: [0.85, 0.85, 0.85],
            keyframes: [
              kf(0, [2.6, 1.6, 0], [0, 0, 12], [0.85, 0.85, 0.85], "linear"),
              kf(1.5, [0, 2.2, 2.6], [10, 90, 6], [0.85, 0.85, 0.85], "linear"),
              kf(3.0, [-2.6, 1.6, 0], [0, 180, -12], [0.85, 0.85, 0.85], "linear"),
              kf(4.5, [0, 1.1, -2.6], [-10, 270, -6], [0.85, 0.85, 0.85], "linear"),
              kf(6.0, [2.6, 1.6, 0], [0, 360, 12], [0.85, 0.85, 0.85], "linear"),
            ],
          },
          {
            id: "ring-1",
            name: "Orbit Ring",
            kind: "ring",
            color: "#e62429",
            metalness: 0.65,
            roughness: 0.3,
            emissive: "#e62429",
            emissiveIntensity: 1.2,
            visible: true,
            position: [0, 1.2, 0],
            rotation: [18, 0, 0],
            scale: [2.8, 2.8, 2.8],
            keyframes: [
              kf(0, [0, 1.2, 0], [18, 0, 0], [2.8, 2.8, 2.8], "linear"),
              kf(6, [0, 1.2, 0], [18, 360, 0], [2.8, 2.8, 2.8], "linear"),
            ],
          },
        ],
      };

    case "robot-wave":
      return {
        id: crypto.randomUUID(),
        name: "Robotic Arm Wave",
        duration: 5,
        fps: 30,
        lighting: "studio-day",
        updatedAt: now,
        objects: [
          {
            id: "arm-stage",
            name: "Turntable Stage",
            kind: "platform",
            color: "#475569",
            metalness: 0.6,
            roughness: 0.42,
            emissive: "#f59e0b",
            emissiveIntensity: 1.0,
            visible: true,
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            keyframes: [],
          },
          {
            id: "arm-1",
            name: "Servo Arm",
            kind: "robotArm",
            color: "#e62429",
            metalness: 0.72,
            roughness: 0.28,
            emissive: "#f59e0b",
            emissiveIntensity: 1.6,
            visible: true,
            position: [0, 0.36, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            keyframes: [
              kf(0, [0, 0.36, 0], [0, 0, 0], [1, 1, 1], "easeInOut"),
              kf(1.25, [0, 0.36, 0], [0, 95, 8], [1, 1, 1], "easeInOut"),
              kf(2.5, [0, 0.36, 0], [0, 180, -6], [1, 1, 1], "easeInOut"),
              kf(3.75, [0, 0.36, 0], [0, -75, 10], [1, 1, 1], "easeInOut"),
              kf(5.0, [0, 0.36, 0], [0, 0, 0], [1, 1, 1], "easeInOut"),
            ],
          },
          {
            id: "target-orb",
            name: "Target Orb",
            kind: "sphere",
            color: "#f59e0b",
            metalness: 0.2,
            roughness: 0.15,
            emissive: "#f59e0b",
            emissiveIntensity: 1.5,
            visible: true,
            position: [1.45, 0.36, 0.65],
            rotation: [0, 0, 0],
            scale: [0.65, 0.65, 0.65],
            keyframes: [
              kf(0, [1.45, 0.36, 0.65], [0, 0, 0], [0.65, 0.65, 0.65], "bounce"),
              kf(2.5, [1.45, 1.85, 0.65], [0, 180, 0], [0.8, 0.8, 0.8], "easeOut"),
              kf(5.0, [1.45, 0.36, 0.65], [0, 360, 0], [0.65, 0.65, 0.65], "bounce"),
            ],
          },
        ],
      };

    case "empty":
      return {
        id: crypto.randomUUID(),
        name: "Blank Stage",
        duration: 6,
        fps: 30,
        lighting: "dark-lab",
        updatedAt: now,
        objects: [],
      };

    case "reactor-showcase":
    default:
      return {
        id: crypto.randomUUID(),
        name: "Reactor Showcase",
        duration: 6,
        fps: 30,
        lighting: "dark-lab",
        updatedAt: now,
        objects: [
          {
            id: "stage-1",
            name: "Display Pedestal",
            kind: "platform",
            color: "#29303d",
            metalness: 0.82,
            roughness: 0.32,
            emissive: "#e62429",
            emissiveIntensity: 1.2,
            visible: true,
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            keyframes: [],
          },
          {
            id: "reactor-1",
            name: "SPIDER Core",
            kind: "reactor",
            color: "#cbd5e1",
            metalness: 0.92,
            roughness: 0.18,
            emissive: "#e62429",
            emissiveIntensity: 2.1,
            visible: true,
            position: [0, 0.65, 0],
            rotation: [0, 0, 0],
            scale: [1.1, 1.1, 1.1],
            keyframes: [
              kf(0, [0, 0.65, 0], [0, 0, 0], [1.1, 1.1, 1.1], "easeInOut"),
              kf(1.5, [0, 1.35, 0], [18, 90, 0], [1.18, 1.18, 1.18], "easeInOut"),
              kf(3.0, [0, 1.05, 0], [0, 180, 16], [1.1, 1.1, 1.1], "easeInOut"),
              kf(4.5, [0, 1.45, 0], [-18, 270, 0], [1.2, 1.2, 1.2], "easeInOut"),
              kf(6.0, [0, 0.65, 0], [0, 360, 0], [1.1, 1.1, 1.1], "easeInOut"),
            ],
          },
          {
            id: "gimbal-1",
            name: "Outer Gimbal",
            kind: "ring",
            color: "#64748b",
            metalness: 0.9,
            roughness: 0.24,
            emissive: "#e62429",
            emissiveIntensity: 0.9,
            visible: true,
            position: [0, 1.05, 0],
            rotation: [65, 0, 0],
            scale: [1.75, 1.75, 1.75],
            keyframes: [
              kf(0, [0, 1.05, 0], [65, 0, 0], [1.75, 1.75, 1.75], "linear"),
              kf(6.0, [0, 1.05, 0], [65, 360, 360], [1.75, 1.75, 1.75], "linear"),
            ],
          },
        ],
      };
  }
}

export function applyQuickMotion(
  obj: SceneObject,
  motion: "spin" | "hover" | "bounce" | "pulse" | "orbit",
  duration: number
): SceneObject {
  const [px, py, pz] = obj.position;
  const [rx, ry, rz] = obj.rotation;
  const [sx, sy, sz] = obj.scale;
  const half = Number((duration / 2).toFixed(2));
  const q1 = Number((duration * 0.25).toFixed(2));
  const q3 = Number((duration * 0.75).toFixed(2));

  switch (motion) {
    case "spin":
      return {
        ...obj,
        keyframes: [
          kf(0, [px, py, pz], [rx, ry, rz], [sx, sy, sz], "linear"),
          kf(duration, [px, py, pz], [rx, ry + 360, rz], [sx, sy, sz], "linear"),
        ],
      };
    case "hover":
      return {
        ...obj,
        keyframes: [
          kf(0, [px, py, pz], [rx, ry, rz], [sx, sy, sz], "easeInOut"),
          kf(half, [px, py + 0.9, pz], [rx, ry + 35, rz], [sx, sy, sz], "easeInOut"),
          kf(duration, [px, py, pz], [rx, ry, rz], [sx, sy, sz], "easeInOut"),
        ],
      };
    case "bounce":
      return {
        ...obj,
        keyframes: [
          kf(0, [px, py, pz], [rx, ry, rz], [sx, sy, sz], "easeOut"),
          kf(half, [px, py + 1.8, pz], [rx, ry, rz], [sx * 0.92, sy * 1.12, sz * 0.92], "easeOut"),
          kf(duration, [px, py, pz], [rx, ry, rz], [sx, sy, sz], "bounce"),
        ],
      };
    case "pulse":
      return {
        ...obj,
        keyframes: [
          kf(0, [px, py, pz], [rx, ry, rz], [sx, sy, sz], "easeInOut"),
          kf(half, [px, py, pz], [rx, ry, rz], [sx * 1.38, sy * 1.38, sz * 1.38], "easeInOut"),
          kf(duration, [px, py, pz], [rx, ry, rz], [sx, sy, sz], "easeInOut"),
        ],
      };
    case "orbit": {
      const r = Math.max(1.8, Math.hypot(px, pz));
      return {
        ...obj,
        keyframes: [
          kf(0, [r, py, 0], [rx, 0, rz], [sx, sy, sz], "linear"),
          kf(q1, [0, py + 0.35, r], [rx, 90, rz], [sx, sy, sz], "linear"),
          kf(half, [-r, py, 0], [rx, 180, rz], [sx, sy, sz], "linear"),
          kf(q3, [0, py - 0.15, -r], [rx, 270, rz], [sx, sy, sz], "linear"),
          kf(duration, [r, py, 0], [rx, 360, rz], [sx, sy, sz], "linear"),
        ],
      };
    }
  }
}

export const PRESET_LIST = [
  { id: "reactor-showcase", label: "Reactor Showcase" },
  { id: "drone-flight", label: "Hover Drone Flight" },
  { id: "orbital-sats", label: "Orbital Satellites" },
  { id: "robot-wave", label: "Robotic Arm Wave" },
  { id: "empty", label: "Blank Stage" },
];
