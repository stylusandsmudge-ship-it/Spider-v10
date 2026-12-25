import * as THREE from "three";
import type { EasingType, Keyframe, SceneObject, Vec3 } from "./types";

export function applyEasing(t: number, easing: EasingType): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case "easeIn":
      return x * x;
    case "easeOut":
      return 1 - (1 - x) * (1 - x);
    case "easeInOut":
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    case "bounce": {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const y = x - 1.5 / d1;
        return n1 * y * y + 0.75;
      }
      if (x < 2.5 / d1) {
        const y = x - 2.25 / d1;
        return n1 * y * y + 0.9375;
      }
      const y = x - 2.625 / d1;
      return n1 * y * y + 0.984375;
    }
    case "linear":
    default:
      return x;
  }
}

export function sampleObjectTransform(
  obj: SceneObject,
  time: number
): { position: Vec3; rotation: Vec3; scale: Vec3 } {
  const kfs = obj.keyframes;
  if (!kfs || kfs.length === 0) {
    return {
      position: [...obj.position] as Vec3,
      rotation: [...obj.rotation] as Vec3,
      scale: [...obj.scale] as Vec3,
    };
  }
  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  if (time <= sorted[0].time) {
    return {
      position: [...sorted[0].position] as Vec3,
      rotation: [...sorted[0].rotation] as Vec3,
      scale: [...sorted[0].scale] as Vec3,
    };
  }
  const last = sorted[sorted.length - 1];
  if (time >= last.time) {
    return {
      position: [...last.position] as Vec3,
      rotation: [...last.rotation] as Vec3,
      scale: [...last.scale] as Vec3,
    };
  }

  let prev: Keyframe = sorted[0];
  let next: Keyframe = last;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (time >= sorted[i].time && time <= sorted[i + 1].time) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.time - prev.time);
  const alpha = applyEasing((time - prev.time) / span, next.easing);
  const lerp = (a: number, b: number) => a + (b - a) * alpha;

  return {
    position: [
      lerp(prev.position[0], next.position[0]),
      lerp(prev.position[1], next.position[1]),
      lerp(prev.position[2], next.position[2]),
    ],
    rotation: [
      lerp(prev.rotation[0], next.rotation[0]),
      lerp(prev.rotation[1], next.rotation[1]),
      lerp(prev.rotation[2], next.rotation[2]),
    ],
    scale: [
      lerp(prev.scale[0], next.scale[0]),
      lerp(prev.scale[1], next.scale[1]),
      lerp(prev.scale[2], next.scale[2]),
    ],
  };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
    grad.addColorStop(0, "rgba(0,0,0,0.62)");
    grad.addColorStop(0.55, "rgba(0,0,0,0.24)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStudioFloorTexture(isLight: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = isLight ? "#c9d2dc" : "#0b0f16";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = isLight ? "rgba(30,41,59,0.12)" : "rgba(148,163,184,0.11)";
    ctx.lineWidth = 1;
    const step = size / 8;
    for (let i = 0; i <= 8; i++) {
      const p = Math.round(i * step) + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    ctx.strokeStyle = isLight ? "rgba(30,41,59,0.22)" : "rgba(230,36,41,0.18)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function makePrimaryMat(def: SceneObject): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(def.color),
    metalness: def.metalness,
    roughness: def.roughness,
    emissive: new THREE.Color(def.emissive),
    emissiveIntensity: def.emissiveIntensity,
    clearcoat: def.metalness > 0.5 ? 0.35 : 0.1,
    clearcoatRoughness: 0.25,
  });
}

function makeSecondaryMat(color: string, metalness: number, roughness: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    metalness,
    roughness,
  });
}

function makeGlowMat(color: string, intensity: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: Math.max(0.4, intensity),
    roughness: 0.2,
    metalness: 0.1,
  });
}

function tagMesh(mesh: THREE.Mesh, objectId: string, castShadow: boolean, isPrimary = false) {
  mesh.castShadow = castShadow;
  mesh.receiveShadow = castShadow;
  mesh.userData.animObjectId = objectId;
  mesh.userData.isPrimaryMat = isPrimary;
}

export function buildSceneObjectGroup(def: SceneObject, isSoftwareGl: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = def.id;
  group.userData.animObjectId = def.id;
  group.userData.kind = def.kind;

  const primaryMat = makePrimaryMat(def);
  const cast = !isSoftwareGl;

  switch (def.kind) {
    case "reactor": {
      const darkSteel = makeSecondaryMat("#1f2633", 0.88, 0.38);
      const glow = makeGlowMat(def.emissive || "#e62429", def.emissiveIntensity || 1.8);

      const outerHousing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 20, 48), primaryMat);
      outerHousing.rotation.x = Math.PI / 2;
      tagMesh(outerHousing, def.id, cast, true);
      group.add(outerHousing);

      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 16, 40), glow);
      innerRing.rotation.x = Math.PI / 2;
      innerRing.userData.isGlowMat = true;
      tagMesh(innerRing, def.id, cast, false);
      group.add(innerRing);

      const coreSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), glow);
      coreSphere.userData.isGlowMat = true;
      tagMesh(coreSphere, def.id, cast, false);
      group.add(coreSphere);

      const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.18, 0.18, 24), darkSteel);
      baseRing.position.y = -0.22;
      tagMesh(baseRing, def.id, cast, false);
      group.add(baseRing);

      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.18, 0.34), darkSteel);
        strut.position.set(Math.cos(angle) * 0.82, 0.06, Math.sin(angle) * 0.82);
        strut.rotation.y = -angle + Math.PI / 2;
        tagMesh(strut, def.id, cast, false);
        group.add(strut);
      }

      const cap = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.03, 12, 32), darkSteel);
      cap.position.y = 0.24;
      cap.rotation.x = Math.PI / 2;
      tagMesh(cap, def.id, cast, false);
      group.add(cap);

      // Pivot vertically so base rests flush at y=0
      group.children.forEach((child) => {
        child.position.y += 0.31;
      });
      break;
    }

    case "drone": {
      const darkCarbon = makeSecondaryMat("#191f2a", 0.35, 0.62);
      const glow = makeGlowMat(def.emissive || "#38bdf8", Math.max(1.2, def.emissiveIntensity));

      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.56), primaryMat);
      hull.position.y = 0.32;
      tagMesh(hull, def.id, cast, true);
      group.add(hull);

      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 12), darkCarbon);
      canopy.scale.set(1.25, 0.58, 0.9);
      canopy.position.set(0, 0.44, 0.04);
      tagMesh(canopy, def.id, cast, false);
      group.add(canopy);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.08), glow);
      visor.position.set(0, 0.36, 0.29);
      visor.userData.isGlowMat = true;
      tagMesh(visor, def.id, cast, false);
      group.add(visor);

      const armPositions: Array<[number, number]> = [
        [0.62, 0.52],
        [-0.62, 0.52],
        [0.62, -0.52],
        [-0.62, -0.52],
      ];
      armPositions.forEach(([x, z]) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.07, 0.09), darkCarbon);
        arm.position.set(x * 0.65, 0.31, z * 0.65);
        arm.rotation.y = Math.atan2(-z, x);
        tagMesh(arm, def.id, cast, false);
        group.add(arm);

        const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 10, 24), primaryMat);
        shroud.rotation.x = Math.PI / 2;
        shroud.position.set(x, 0.33, z);
        tagMesh(shroud, def.id, cast, true);
        group.add(shroud);

        const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.06, 16), glow);
        thruster.position.set(x, 0.3, z);
        thruster.userData.isGlowMat = true;
        tagMesh(thruster, def.id, cast, false);
        group.add(thruster);
      });
      break;
    }

    case "robotArm": {
      const darkJoint = makeSecondaryMat("#202632", 0.72, 0.44);
      const glow = makeGlowMat(def.emissive || "#f59e0b", Math.max(1.0, def.emissiveIntensity));

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.64, 0.28, 24), darkJoint);
      base.position.y = 0.14;
      tagMesh(base, def.id, cast, false);
      group.add(base);

      const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.26, 20), primaryMat);
      turret.position.y = 0.41;
      tagMesh(turret, def.id, cast, true);
      group.add(turret);

      const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, 0.22), primaryMat);
      lowerArm.position.set(0.15, 0.96, 0);
      lowerArm.rotation.z = -0.26;
      tagMesh(lowerArm, def.id, cast, true);
      group.add(lowerArm);

      const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.32, 18), darkJoint);
      elbow.rotation.x = Math.PI / 2;
      elbow.position.set(0.3, 1.5, 0);
      tagMesh(elbow, def.id, cast, false);
      group.add(elbow);

      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.16), primaryMat);
      upperArm.position.set(0.05, 1.88, 0);
      upperArm.rotation.z = 0.56;
      tagMesh(upperArm, def.id, cast, true);
      group.add(upperArm);

      const wrist = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), glow);
      wrist.position.set(-0.22, 2.28, 0);
      wrist.userData.isGlowMat = true;
      tagMesh(wrist, def.id, cast, false);
      group.add(wrist);

      const jawL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.08), darkJoint);
      jawL.position.set(-0.34, 2.4, 0.07);
      tagMesh(jawL, def.id, cast, false);
      group.add(jawL);

      const jawR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.08), darkJoint);
      jawR.position.set(-0.34, 2.4, -0.07);
      tagMesh(jawR, def.id, cast, false);
      group.add(jawR);
      break;
    }

    case "satellite": {
      const panelMat = makeSecondaryMat("#1d4ed8", 0.6, 0.25);
      const darkTrim = makeSecondaryMat("#1e293b", 0.85, 0.38);
      const glow = makeGlowMat(def.emissive || "#38bdf8", Math.max(1.2, def.emissiveIntensity));

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.68, 8), primaryMat);
      body.position.y = 0.6;
      tagMesh(body, def.id, cast, true);
      group.add(body);

      const wingL = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 0.42), panelMat);
      wingL.position.set(-0.84, 0.6, 0);
      tagMesh(wingL, def.id, cast, false);
      group.add(wingL);

      const wingR = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 0.42), panelMat);
      wingR.position.set(0.84, 0.6, 0);
      tagMesh(wingR, def.id, cast, false);
      group.add(wingR);

      const spar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.07), darkTrim);
      spar.position.y = 0.6;
      tagMesh(spar, def.id, cast, false);
      group.add(spar);

      const dish = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 18, 1, true), primaryMat);
      dish.rotation.x = Math.PI;
      dish.position.set(0, 1.02, 0);
      tagMesh(dish, def.id, cast, true);
      group.add(dish);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 12), glow);
      beacon.position.set(0, 1.12, 0);
      beacon.userData.isGlowMat = true;
      tagMesh(beacon, def.id, cast, false);
      group.add(beacon);
      break;
    }

    case "platform": {
      const darkRim = makeSecondaryMat("#161b24", 0.78, 0.42);
      const glow = makeGlowMat(def.emissive || "#e62429", Math.max(0.8, def.emissiveIntensity));

      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.05, 0.24, 48), darkRim);
      base.position.y = 0.12;
      tagMesh(base, def.id, cast, false);
      group.add(base);

      const top = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.72, 0.12, 48), primaryMat);
      top.position.y = 0.3;
      tagMesh(top, def.id, cast, true);
      group.add(top);

      const accentRing = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.028, 10, 64), glow);
      accentRing.rotation.x = Math.PI / 2;
      accentRing.position.y = 0.26;
      accentRing.userData.isGlowMat = true;
      tagMesh(accentRing, def.id, cast, false);
      group.add(accentRing);
      break;
    }

    case "cube": {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), primaryMat);
      mesh.position.y = 0.5;
      tagMesh(mesh, def.id, cast, true);
      group.add(mesh);
      break;
    }

    case "sphere": {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 24), primaryMat);
      mesh.position.y = 0.55;
      tagMesh(mesh, def.id, cast, true);
      group.add(mesh);
      break;
    }

    case "torus": {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.18, 20, 48), primaryMat);
      mesh.position.y = 0.76;
      tagMesh(mesh, def.id, cast, true);
      group.add(mesh);
      break;
    }

    case "cylinder": {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.2, 32), primaryMat);
      mesh.position.y = 0.6;
      tagMesh(mesh, def.id, cast, true);
      group.add(mesh);
      break;
    }

    case "cone": {
      const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.25, 28), primaryMat);
      mesh.position.y = 0.625;
      tagMesh(mesh, def.id, cast, true);
      group.add(mesh);
      break;
    }

    case "icosahedron": {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), primaryMat);
      mesh.position.y = 0.6;
      tagMesh(mesh, def.id, cast, true);
      group.add(mesh);
      break;
    }

    case "ring": {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.045, 14, 56), primaryMat);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = 0.5;
      tagMesh(mesh, def.id, cast, true);
      group.add(mesh);
      break;
    }
  }

  return group;
}

export function applyMaterialProps(group: THREE.Group, def: SceneObject) {
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mat = node.material;
    if (node.userData.isPrimaryMat && mat instanceof THREE.MeshPhysicalMaterial) {
      mat.color.set(def.color);
      mat.metalness = def.metalness;
      mat.roughness = def.roughness;
      mat.emissive.set(def.emissive);
      mat.emissiveIntensity = def.emissiveIntensity;
    } else if (node.userData.isGlowMat && mat instanceof THREE.MeshStandardMaterial) {
      mat.color.set(def.emissive);
      mat.emissive.set(def.emissive);
      mat.emissiveIntensity = Math.max(0.4, def.emissiveIntensity);
    }
  });
}

export function disposeGroup(group: THREE.Group) {
  group.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.geometry?.dispose();
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((m) => m?.dispose());
    }
  });
}
