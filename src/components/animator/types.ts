export type PrimitiveKind =
  | "reactor"
  | "drone"
  | "robotArm"
  | "satellite"
  | "cube"
  | "sphere"
  | "torus"
  | "cylinder"
  | "cone"
  | "icosahedron"
  | "ring"
  | "platform";

export type EasingType = "linear" | "easeIn" | "easeOut" | "easeInOut" | "bounce";

export type LightingPreset = "dark-lab" | "studio-day" | "cyber-red";

export type Vec3 = [number, number, number];

export interface Keyframe {
  id: string;
  time: number; // seconds
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
  easing: EasingType;
}

export interface SceneObject {
  id: string;
  name: string;
  kind: PrimitiveKind;
  color: string;
  metalness: number;
  roughness: number;
  emissive: string;
  emissiveIntensity: number;
  visible: boolean;
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
  keyframes: Keyframe[];
}

export interface AnimProject {
  id: string;
  name: string;
  duration: number; // seconds
  fps: number;
  lighting: LightingPreset;
  objects: SceneObject[];
  updatedAt: number;
}

export const PRIMITIVE_CATALOG: Array<{
  kind: PrimitiveKind;
  label: string;
  category: "Composite" | "Basic";
  description: string;
}> = [
  { kind: "reactor", label: "Arc Reactor", category: "Composite", description: "Multi-ring glowing energy core" },
  { kind: "drone", label: "Hover Drone", category: "Composite", description: "Quad-rotor sci-fi reconnaissance craft" },
  { kind: "robotArm", label: "Robotic Arm", category: "Composite", description: "Articulated studio servo arm" },
  { kind: "satellite", label: "Orbital Sat", category: "Composite", description: "Solar-array communications probe" },
  { kind: "platform", label: "Stage Pedestal", category: "Composite", description: "Beveled display turntable plinth" },
  { kind: "cube", label: "Cube", category: "Basic", description: "Chamfer-ready solid box" },
  { kind: "sphere", label: "Sphere", category: "Basic", description: "Smooth high-segment sphere" },
  { kind: "torus", label: "Torus", category: "Basic", description: "Tubular halo ring" },
  { kind: "cylinder", label: "Cylinder", category: "Basic", description: "Solid column primitive" },
  { kind: "cone", label: "Cone", category: "Basic", description: "Tapered geometric spire" },
  { kind: "icosahedron", label: "Crystal Core", category: "Basic", description: "Faceted geodesic gem" },
  { kind: "ring", label: "Flat Ring", category: "Basic", description: "Precision gimbal disc" },
];

export const EASING_OPTIONS: Array<{ value: EasingType; label: string }> = [
  { value: "linear", label: "Linear" },
  { value: "easeIn", label: "Ease In" },
  { value: "easeOut", label: "Ease Out" },
  { value: "easeInOut", label: "Ease In / Out" },
  { value: "bounce", label: "Bounce" },
];

export const LIGHTING_OPTIONS: Array<{ id: LightingPreset; label: string; bg: string }> = [
  { id: "dark-lab", label: "Dark Lab", bg: "#07090d" },
  { id: "studio-day", label: "Studio Light", bg: "#d9e1ea" },
  { id: "cyber-red", label: "Cyber Red", bg: "#0b0507" },
];
