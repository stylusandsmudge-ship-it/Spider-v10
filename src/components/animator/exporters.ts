import type { AnimProject, SceneObject } from "./types";

const STORAGE_KEY = "spider_v10_anim_projects";

export function loadSavedAnimProjects(): AnimProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAnimProject(project: AnimProject): AnimProject[] {
  const existing = loadSavedAnimProjects().filter((p) => p.id !== project.id);
  const next = [{ ...project, updatedAt: Date.now() }, ...existing].slice(0, 20);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function deleteSavedAnimProject(id: string): AnimProject[] {
  const next = loadSavedAnimProjects().filter((p) => p.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function hexToRgbTuple(hex: string): string {
  const clean = hex.replace("#", "").padEnd(6, "0").slice(0, 6);
  const r = (parseInt(clean.slice(0, 2), 16) / 255).toFixed(3);
  const g = (parseInt(clean.slice(2, 4), 16) / 255).toFixed(3);
  const b = (parseInt(clean.slice(4, 6), 16) / 255).toFixed(3);
  return `(${r}, ${g}, ${b}, 1.0)`;
}

function safePyStr(input: string): string {
  return input.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}

function blenderPrimitiveSnippet(obj: SceneObject): string {
  switch (obj.kind) {
    case "sphere":
      return `bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.55, location=(0, 0, 0.55))`;
    case "torus":
    case "ring":
    case "reactor":
      return `bpy.ops.mesh.primitive_torus_add(major_radius=0.8, minor_radius=${obj.kind === "ring" ? "0.05" : "0.14"}, major_segments=48, location=(0, 0, 0.5))`;
    case "cylinder":
    case "platform":
      return `bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=${obj.kind === "platform" ? "1.8" : "0.45"}, depth=${obj.kind === "platform" ? "0.3" : "1.2"}, location=(0, 0, ${obj.kind === "platform" ? "0.15" : "0.6"}))`;
    case "cone":
      return `bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.55, depth=1.25, location=(0, 0, 0.625))`;
    case "icosahedron":
      return `bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.6, location=(0, 0, 0.6))`;
    default:
      return `bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.5))`;
  }
}

export function exportProjectToBlenderPython(project: AnimProject): string {
  const fps = project.fps || 30;
  const totalFrames = Math.max(1, Math.round(project.duration * fps));
  const bgColor =
    project.lighting === "studio-day"
      ? "(0.85, 0.88, 0.92, 1.0)"
      : project.lighting === "cyber-red"
        ? "(0.04, 0.015, 0.02, 1.0)"
        : "(0.025, 0.032, 0.048, 1.0)";

  const objBlocks = project.objects
    .map((obj, idx) => {
      const matVar = `mat_${idx}`;
      const objVar = `obj_${idx}`;
      const rad = (deg: number) => ((deg * Math.PI) / 180).toFixed(4);
      const kfLines =
        obj.keyframes.length > 0
          ? [...obj.keyframes]
              .sort((a, b) => a.time - b.time)
              .map((kf) => {
                const frame = Math.max(1, Math.round(kf.time * fps) + 1);
                // Convert Three.js Y-up to Blender Z-up: (x, -z, y)
                return [
                  `${objVar}.location = (${kf.position[0].toFixed(3)}, ${(-kf.position[2]).toFixed(3)}, ${kf.position[1].toFixed(3)})`,
                  `${objVar}.rotation_euler = (${rad(kf.rotation[0])}, ${rad(-kf.rotation[2])}, ${rad(kf.rotation[1])})`,
                  `${objVar}.scale = (${kf.scale[0].toFixed(3)}, ${kf.scale[2].toFixed(3)}, ${kf.scale[1].toFixed(3)})`,
                  `${objVar}.keyframe_insert(data_path="location", frame=${frame})`,
                  `${objVar}.keyframe_insert(data_path="rotation_euler", frame=${frame})`,
                  `${objVar}.keyframe_insert(data_path="scale", frame=${frame})`,
                ].join("\n");
              })
              .join("\n")
          : [
              `${objVar}.location = (${obj.position[0].toFixed(3)}, ${(-obj.position[2]).toFixed(3)}, ${obj.position[1].toFixed(3)})`,
              `${objVar}.rotation_euler = (${rad(obj.rotation[0])}, ${rad(-obj.rotation[2])}, ${rad(obj.rotation[1])})`,
              `${objVar}.scale = (${obj.scale[0].toFixed(3)}, ${obj.scale[2].toFixed(3)}, ${obj.scale[1].toFixed(3)})`,
            ].join("\n");

      return `# --- ${safePyStr(obj.name)} (${obj.kind}) ---
${blenderPrimitiveSnippet(obj)}
${objVar} = bpy.context.active_object
${objVar}.name = "${safePyStr(obj.name)}"
${matVar} = make_pbr_material("${safePyStr(obj.name)}_Mat", ${hexToRgbTuple(obj.color)}, ${obj.metalness.toFixed(2)}, ${obj.roughness.toFixed(2)}, ${hexToRgbTuple(obj.emissive)}, ${obj.emissiveIntensity.toFixed(2)})
if ${objVar}.data.materials:
    ${objVar}.data.materials[0] = ${matVar}
else:
    ${objVar}.data.materials.append(${matVar})
${kfLines}
`;
    })
    .join("\n");

  return `# SPIDER V10 3D Animation Maker Export — "${safePyStr(project.name)}"
# Created with harsha the future's Tony stark's SPIDER V10 Suite
# Compatible with Blender 3.6 - 4.x

import bpy
import math

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = ${fps}
scene.frame_start = 1
scene.frame_end = ${totalFrames}

# World background
world = bpy.data.worlds.new("SpiderWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = ${bgColor}
    bg.inputs[1].default_value = 0.8

def make_pbr_material(name, base_color, metalness, roughness, emissive_color, emissive_strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_color
        bsdf.inputs["Metallic"].default_value = metalness
        bsdf.inputs["Roughness"].default_value = roughness
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emissive_color
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = emissive_color
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat

# 3-Point Studio Lighting
def add_area_light(name, location, energy, size, color):
    bpy.ops.object.light_add(type="AREA", location=location)
    light = bpy.context.active_object
    light.name = name
    light.data.energy = energy
    light.data.size = size
    light.data.color = color
    return light

add_area_light("KeyLight", (4.5, -4.5, 5.5), 420.0, 3.0, (1.0, 0.96, 0.92))
add_area_light("FillLight", (-5.0, -2.5, 3.5), 180.0, 4.0, (0.78, 0.88, 1.0))
add_area_light("RimLight", (0.0, 5.5, 4.0), 300.0, 2.5, (1.0, 0.35, 0.35))

# Camera
bpy.ops.object.camera_add(location=(5.5, -6.5, 4.2), rotation=(math.radians(60), 0, math.radians(40)))
scene.camera = bpy.context.active_object

${objBlocks}

scene.frame_set(1)
print("SPIDER V10 animation imported: ${safePyStr(project.name)} (${totalFrames} frames @ ${fps} fps)")
`;
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}
