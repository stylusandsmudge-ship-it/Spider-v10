import React, { memo, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ReactorState } from "../types/spider";
import { spiderAudio } from "../services/voiceEngine";
import { detectSoftwareWebGLSync } from "../services/hardware";

interface SpiderReactor3DProps {
  state: ReactorState;
  accentHex: string;
  size?: number;
  animationIntensity?: number;
  onClick?: () => void;
  interactive?: boolean;
  orbitEnabled?: boolean;
  fullBleed?: boolean;
  allowFullscreenZoom?: boolean;
}

const STATE_PALETTE: Record<ReactorState, { speed: number; irisOpen: number; pulse: number }> = {
  sleeping: { speed: 0.24, irisOpen: 0.14, pulse: 0.22 },
  listening: { speed: 0.92, irisOpen: 0.8, pulse: 0.76 },
  thinking: { speed: 2.2, irisOpen: 0.56, pulse: 0.95 },
  speaking: { speed: 1.4, irisOpen: 0.92, pulse: 1.05 },
  executing: { speed: 1.85, irisOpen: 0.68, pulse: 0.88 },
  error: { speed: 2.6, irisOpen: 0.3, pulse: 1.25 },
  offline: { speed: 0.16, irisOpen: 0.15, pulse: 0.14 },
};

function createTelemetryDialTexture(accentHex: string): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const r1 = isMajor ? 412 : 428;
    const r2 = isMajor ? 464 : 450;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.strokeStyle = isMajor ? accentHex : "rgba(212, 216, 224, 0.35)";
    ctx.lineWidth = isMajor ? 5 : 2;
    ctx.stroke();
  }

  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  const arcs = [
    [0.1, 0.82],
    [1.08, 1.92],
    [2.16, 2.98],
    [3.32, 4.1],
    [4.38, 5.18],
    [5.46, 6.08],
  ];
  for (const [s, e] of arcs) {
    ctx.beginPath();
    ctx.arc(cx, cy, 392, s, e);
    ctx.stroke();
  }

  ctx.lineWidth = 3.5;
  ctx.strokeStyle = accentHex;
  for (const [s, e] of [
    [0.18, 0.56],
    [1.5, 1.85],
    [2.32, 2.72],
    [3.68, 4.0],
    [4.52, 4.9],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 370, s, e);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCoreGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
  grad.addColorStop(0.28, "rgba(255, 255, 255, 0.45)");
  grad.addColorStop(0.65, "rgba(255, 255, 255, 0.08)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpiderBladeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.048);
  shape.lineTo(0.48, -0.1);
  shape.quadraticCurveTo(0.74, -0.05, 0.9, 0.14);
  shape.lineTo(0.76, 0.2);
  shape.quadraticCurveTo(0.56, 0.06, 0.12, 0.065);
  shape.lineTo(0, 0.048);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

const SpiderReactor3DImpl: React.FC<SpiderReactor3DProps> = ({
  state,
  accentHex,
  size = 360,
  animationIntensity = 1.0,
  onClick,
  interactive = true,
  orbitEnabled = true,
  fullBleed = false,
  allowFullscreenZoom = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<ReactorState>(state);
  const accentRef = useRef<string>(accentHex);
  const intensityRef = useRef<number>(animationIntensity);
  const onClickRef = useRef(onClick);
  const orbitEnabledRef = useRef(orbitEnabled);
  const allowFullscreenZoomRef = useRef(allowFullscreenZoom);
  const resetZoomRef = useRef<(() => void) | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [isFullscreenZoom, setIsFullscreenZoom] = useState(false);
  const isFullscreenZoomRef = useRef(false);

  stateRef.current = state;
  accentRef.current = accentHex;
  intensityRef.current = animationIntensity;
  onClickRef.current = onClick;
  orbitEnabledRef.current = orbitEnabled;
  allowFullscreenZoomRef.current = allowFullscreenZoom;
  isFullscreenZoomRef.current = isFullscreenZoom;

  useEffect(() => {
    if (!isFullscreenZoom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        resetZoomRef.current?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreenZoom]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGLSync();
    const width = Math.max(1, container.clientWidth || size);
    const height = Math.max(1, container.clientHeight || size);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setContextLost(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    renderer.domElement.addEventListener("webglcontextrestored", onRestored);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const defaultZoom = 6.2;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    camera.position.set(0, 0.1, defaultZoom);

    const hemi = new THREE.HemisphereLight(0xdbe7ff, 0x1e090c, 1.0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1e8, 2.4);
    keyLight.position.set(4, 5, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x88b4ff, 1.5);
    rimLight.position.set(-5, -2, -4);
    scene.add(rimLight);

    const coreLight = new THREE.PointLight(new THREE.Color(accentRef.current), 7.0, 10, 1.4);
    coreLight.position.set(0, 0, 0.45);
    scene.add(coreLight);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Custom GLSL Plasma Energy Core
    const coreUniforms = {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uBurst: { value: 0 },
      uColor: { value: new THREE.Color(accentRef.current) },
      uGlow: { value: 0.95 },
    };
    const coreGeo = new THREE.SphereGeometry(0.68, 48, 48);
    const coreMat = new THREE.ShaderMaterial({
      uniforms: coreUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uAudio;
        uniform float uBurst;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          float wave = sin(position.x * 7.5 + uTime * 3.2) *
                       cos(position.y * 7.5 - uTime * 2.5) *
                       sin(position.z * 6.5 + uTime * 2.8);
          float disp = wave * (0.025 + uAudio * 0.14 + uBurst * 0.08);
          vec3 newPos = position + normal * disp;
          vec4 mvPosition = modelViewMatrix * vec4(newPos, 1.0);
          vViewPos = -mvPosition.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uAudio;
        uniform float uBurst;
        uniform vec3 uColor;
        uniform float uGlow;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying vec3 vLocalPos;
        void main() {
          vec3 viewDir = normalize(vViewPos);
          float fresnel = pow(1.0 - max(dot(vNormal, viewDir), 0.0), 2.1);
          float bands = sin(vLocalPos.y * 14.0 - uTime * 4.2) * 0.5 + 0.5;
          float veins = sin(vLocalPos.x * 11.0 + vLocalPos.z * 9.0 + uTime * 2.6) * 0.5 + 0.5;
          float energy = mix(0.45, 1.0, bands * 0.55 + veins * 0.45);
          vec3 hotCore = mix(uColor, vec3(1.0, 0.96, 0.94), fresnel * 0.5 + uAudio * 0.35 + uBurst * 0.45 + energy * 0.22);
          vec3 finalCol = hotCore * (0.7 + uGlow * 0.85 + fresnel * 1.2 + uBurst * 1.1);
          gl_FragColor = vec4(finalCol, 0.96);
        }
      `,
      transparent: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    root.add(coreMesh);

    // 2. Soft Volumetric Radial Core Glow Sprite
    const glowTex = createCoreGlowTexture();
    const glowSpriteMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(accentRef.current),
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowSprite = new THREE.Sprite(glowSpriteMat);
    glowSprite.scale.set(2.8, 2.8, 1);
    glowSprite.position.z = -0.1;
    root.add(glowSprite);

    // 3. Inner Halo Shell
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accentRef.current),
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const haloMesh = new THREE.Mesh(new THREE.SphereGeometry(0.85, 32, 32), haloMat);
    root.add(haloMesh);

    // 4. Geodesic Containment Cage
    const cageGeo = new THREE.IcosahedronGeometry(0.93, 1);
    const cageEdges = new THREE.EdgesGeometry(cageGeo);
    const cageMat = new THREE.LineBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.38,
    });
    const cage = new THREE.LineSegments(cageEdges, cageMat);
    root.add(cage);

    // PBR Materials
    const brushedTitanium = new THREE.MeshStandardMaterial({
      color: 0x303642,
      metalness: 0.94,
      roughness: 0.24,
    });
    const darkGraphite = new THREE.MeshStandardMaterial({
      color: 0x171a22,
      metalness: 0.68,
      roughness: 0.56,
    });
    const silverAccent = new THREE.MeshStandardMaterial({
      color: 0xd0d6e2,
      metalness: 0.96,
      roughness: 0.16,
    });
    const emissiveChannel = new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentRef.current),
      emissive: new THREE.Color(accentRef.current),
      emissiveIntensity: 2.0,
      metalness: 0.2,
      roughness: 0.28,
    });

    // 5. Outer Machined Stator Ring & Armored Shield Arcs
    const outerRingGroup = new THREE.Group();
    outerRingGroup.add(
      new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.128, 24, 96), brushedTitanium),
      new THREE.Mesh(new THREE.TorusGeometry(1.41, 0.028, 12, 96), silverAccent)
    );
    const statorChannel = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.024, 10, 96), emissiveChannel);
    statorChannel.position.z = 0.125;
    outerRingGroup.add(statorChannel);

    // Back armor trim for 360-degree touchable orbit inspection
    const rearRing = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.08, 16, 80), darkGraphite);
    rearRing.position.z = -0.18;
    outerRingGroup.add(rearRing);
    const rearGlow = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.02, 10, 64), emissiveChannel);
    rearGlow.position.z = -0.22;
    outerRingGroup.add(rearGlow);

    // 4 curved armored equatorial shield guards
    for (let i = 0; i < 4; i++) {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(1.75, 0.048, 12, 24, Math.PI * 0.28),
        silverAccent
      );
      arc.rotation.z = (i * Math.PI) / 2 + 0.35;
      outerRingGroup.add(arc);
    }
    root.add(outerRingGroup);

    // 6. 24 Instanced Cooling Vanes
    const vanes = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.11, 0.22, 0.26),
      darkGraphite,
      24
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 1.66, Math.sin(a) * 1.66, 0);
      dummy.rotation.set(0, 0, a + Math.PI / 2);
      dummy.scale.set(1, i % 3 === 0 ? 1.28 : 0.94, 1);
      dummy.updateMatrix();
      vanes.setMatrixAt(i, dummy.matrix);
    }
    vanes.computeBoundingSphere();
    outerRingGroup.add(vanes);

    // 7. 16 Instanced Precision Bolts (front & back depth)
    const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.34, 6);
    boltGeo.rotateX(Math.PI / 2);
    const bolts = new THREE.InstancedMesh(boltGeo, silverAccent, 16);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
      dummy.position.set(Math.cos(a) * 1.56, Math.sin(a) * 1.56, 0);
      dummy.rotation.set(0, 0, a);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bolts.setMatrixAt(i, dummy.matrix);
    }
    bolts.computeBoundingSphere();
    outerRingGroup.add(bolts);

    // 8. 8 Spider-Leg Articulated Emitter Fins (front crown)
    const irisGroup = new THREE.Group();
    const bladeGeo = createSpiderBladeGeometry();
    const bladePivots: THREE.Group[] = [];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const mount = new THREE.Group();
      mount.rotation.z = angle;
      const pivot = new THREE.Group();
      pivot.position.set(1.06, 0, 0.19);
      const blade = new THREE.Mesh(bladeGeo, darkGraphite);
      blade.position.set(0.1, 0, 0);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.02, 0.024), emissiveChannel);
      ridge.position.set(0.16, 0.035, 0.052);
      pivot.add(blade, ridge);
      mount.add(pivot);
      irisGroup.add(mount);
      bladePivots.push(pivot);
    }
    root.add(irisGroup);

    // 9. Dual Counter-Rotating 3D Gimbal Rings with orbiting energy nodes
    const gimbalA = new THREE.Group();
    gimbalA.add(
      new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.04, 16, 80), brushedTitanium),
      new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.015, 10, 48, Math.PI * 0.65), emissiveChannel)
    );
    const nodeGeo = new THREE.SphereGeometry(0.055, 16, 16);
    const nodeA1 = new THREE.Mesh(nodeGeo, emissiveChannel);
    nodeA1.position.set(1.18, 0, 0.04);
    const nodeA2 = new THREE.Mesh(nodeGeo, emissiveChannel);
    nodeA2.position.set(-1.18, 0, 0.04);
    gimbalA.add(nodeA1, nodeA2);
    root.add(gimbalA);

    const gimbalB = new THREE.Group();
    const gimbalBArc = new THREE.Mesh(
      new THREE.TorusGeometry(1.02, 0.014, 8, 40, Math.PI * 0.5),
      emissiveChannel
    );
    gimbalBArc.rotation.z = Math.PI;
    gimbalB.add(
      new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.028, 12, 64), silverAccent),
      gimbalBArc
    );
    root.add(gimbalB);

    // 10. Procedural Optical Telemetry Dial Ring
    let dialTex = createTelemetryDialTexture(accentRef.current);
    dialTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const dialMat = new THREE.MeshBasicMaterial({
      map: dialTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const dialPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.92, 3.92), dialMat);
    dialPlane.position.z = -0.26;
    root.add(dialPlane);

    // 11. Expanding Touch Shockwave / Pulse Ring
    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accentRef.current),
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.014, 8, 96), pulseRingMat);
    root.add(pulseRing);

    // 12. Subtle Optical Containment Dome
    const domeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.96, 32, 32), domeMat);
    dome.renderOrder = 5;
    root.add(dome);

    // 13. Orbiting Micro-Particle Field
    const pCount = 160;
    const pPositions = new Float32Array(pCount * 3);
    const pBaseAngles = new Float32Array(pCount);
    const pRadii = new Float32Array(pCount);
    const pHeights = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.25 + Math.random() * 1.25;
      const z = (Math.random() - 0.5) * 1.3;
      pBaseAngles[i] = a;
      pRadii[i] = r;
      pHeights[i] = z;
      pPositions[i * 3] = Math.cos(a) * r;
      pPositions[i * 3 + 1] = Math.sin(a) * r;
      pPositions[i * 3 + 2] = z;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: new THREE.Color(accentRef.current),
      size: 0.038,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    root.add(new THREE.Points(pGeo, pMat));

    // ---- Touchable Drag-to-Orbit + Inertia + Tap Impulse + Seamless Full-Screen Zoom ----
    let rotX = 0.08;
    let rotY = -0.1;
    let velX = 0;
    let velY = 0;
    let targetZoom = defaultZoom;
    let burstImpulse = 0;

    let dragging = false;
    let movedDist = 0;
    let lastX = 0;
    let lastY = 0;
    const activePointers = new Map<number, { x: number; y: number }>();
    let lastPinchDist = 0;

    const updateZoomState = (nextZoom: number) => {
      targetZoom = THREE.MathUtils.clamp(nextZoom, 1.9, 8.2);
      if (allowFullscreenZoomRef.current) {
        if (!isFullscreenZoomRef.current && targetZoom < 5.3) {
          isFullscreenZoomRef.current = true;
          setIsFullscreenZoom(true);
        } else if (isFullscreenZoomRef.current && targetZoom > 5.85) {
          isFullscreenZoomRef.current = false;
          setIsFullscreenZoom(false);
        }
      }
    };

    resetZoomRef.current = () => {
      targetZoom = defaultZoom;
      isFullscreenZoomRef.current = false;
      setIsFullscreenZoom(false);
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      if (activePointers.size === 1) {
        dragging = true;
        movedDist = 0;
        lastX = e.clientX;
        lastY = e.clientY;
        velX = 0;
        velY = 0;
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2 && orbitEnabledRef.current) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (lastPinchDist > 0) {
          const delta = (lastPinchDist - dist) * 0.015;
          updateZoomState(targetZoom + delta);
        }
        lastPinchDist = dist;
        return;
      }

      if (dragging && orbitEnabledRef.current) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        movedDist += Math.hypot(dx, dy);
        velY = dx * 0.0085;
        velX = dy * 0.0085;
        rotY += velY;
        rotX += velX;
        rotX = THREE.MathUtils.clamp(rotX, -Math.PI * 0.45, Math.PI * 0.45);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        if (dragging && movedDist < 8) {
          burstImpulse = 1.0;
          if (!isFullscreenZoomRef.current) {
            onClickRef.current?.();
          }
        }
        dragging = false;
        lastPinchDist = 0;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!orbitEnabledRef.current) return;
      e.preventDefault();
      updateZoomState(targetZoom + e.deltaY * 0.0032);
    };

    const el = renderer.domElement;
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointercancel", onPointerUp);
    el.addEventListener("wheel", onWheel, { passive: false });

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(80, Math.floor(entry.contentRect.width));
      const h = Math.max(80, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    const _targetColor = new THREE.Color();
    let smoothedAudio = 0;
    let smoothedIris = 0.2;
    let smoothedGlow = 0.5;
    let currentTime = performance.now();
    let elapsed = 0;
    let lastAccent = accentRef.current;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - currentTime) / 1000);
      currentTime = now;

      const activeState = stateRef.current;
      const cfg = STATE_PALETTE[activeState];
      const intensity = intensityRef.current;
      const speedMult = cfg.speed * intensity;
      elapsed += dt * speedMult;

      if (lastAccent !== accentRef.current) {
        lastAccent = accentRef.current;
        const nextDial = createTelemetryDialTexture(lastAccent);
        nextDial.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        dialMat.map = nextDial;
        dialMat.needsUpdate = true;
        dialTex.dispose();
        dialTex = nextDial;
      }

      const liveAudio = spiderAudio.getAmplitude();
      smoothedAudio = THREE.MathUtils.damp(smoothedAudio, liveAudio, 12, dt);
      burstImpulse = THREE.MathUtils.damp(burstImpulse, 0, 5.5, dt);

      if (activeState === "offline") {
        _targetColor.set("#64748B");
      } else if (activeState === "executing") {
        _targetColor.set("#F59E0B");
      } else if (activeState === "error") {
        _targetColor.set("#FF1E1E");
      } else if (activeState === "sleeping") {
        _targetColor.set(accentRef.current).multiplyScalar(0.68);
      } else {
        _targetColor.set(accentRef.current);
      }

      coreUniforms.uColor.value.lerp(_targetColor, Math.min(1, dt * 5));
      coreUniforms.uTime.value = elapsed;
      coreUniforms.uAudio.value = smoothedAudio * (activeState === "sleeping" ? 0.25 : 1.0);
      coreUniforms.uBurst.value = burstImpulse;

      const breathe = Math.sin(now * 0.0022 * cfg.speed) * 0.5 + 0.5;
      const targetGlow =
        activeState === "sleeping"
          ? 0.36 + breathe * 0.16 + burstImpulse * 0.8
          : activeState === "error"
            ? 0.65 + (Math.sin(now * 0.018) * 0.5 + 0.5) * 0.9
            : cfg.pulse * 0.72 + smoothedAudio * 1.15 + breathe * 0.2 + burstImpulse * 0.7;
      smoothedGlow = THREE.MathUtils.damp(smoothedGlow, targetGlow, 8, dt);
      coreUniforms.uGlow.value = smoothedGlow;

      emissiveChannel.color.copy(coreUniforms.uColor.value);
      emissiveChannel.emissive.copy(coreUniforms.uColor.value);
      emissiveChannel.emissiveIntensity = 0.65 + smoothedGlow * 1.85;

      glowSpriteMat.color.copy(coreUniforms.uColor.value);
      glowSpriteMat.opacity = 0.2 + smoothedGlow * 0.34;
      glowSprite.scale.setScalar(2.6 + smoothedAudio * 0.8 + burstImpulse * 1.2 + breathe * 0.2);

      haloMat.color.copy(coreUniforms.uColor.value);
      haloMat.opacity = 0.08 + smoothedGlow * 0.15;
      pMat.color.copy(coreUniforms.uColor.value);
      pulseRingMat.color.copy(coreUniforms.uColor.value);
      pulseRingMat.opacity = 0.14 + smoothedAudio * 0.4 + breathe * 0.12 + burstImpulse * 0.55;

      coreLight.color.copy(coreUniforms.uColor.value);
      coreLight.intensity = 3.0 + smoothedGlow * 6.5;

      const targetIris = cfg.irisOpen + smoothedAudio * 0.45 + burstImpulse * 0.32;
      smoothedIris = THREE.MathUtils.damp(smoothedIris, targetIris, 7, dt);
      for (let i = 0; i < bladePivots.length; i++) {
        bladePivots[i].rotation.z = -0.25 - smoothedIris * 0.72;
        bladePivots[i].position.x = 1.02 + smoothedIris * 0.16;
      }

      const coreScale = 0.96 + smoothedAudio * 0.16 + breathe * 0.03 * intensity + burstImpulse * 0.14;
      coreMesh.scale.setScalar(coreScale);
      haloMesh.scale.setScalar(coreScale * 1.09);
      pulseRing.scale.setScalar(1.0 + breathe * 0.05 + smoothedAudio * 0.08 + burstImpulse * 0.38);

      cage.rotation.x += dt * 0.32 * speedMult;
      cage.rotation.y += dt * 0.46 * speedMult;
      outerRingGroup.rotation.z += dt * 0.14 * speedMult;
      irisGroup.rotation.z -= dt * 0.3 * speedMult;
      dialPlane.rotation.z += dt * 0.09 * speedMult;

      gimbalA.rotation.x = Math.sin(elapsed * 0.7) * (activeState === "thinking" ? 0.92 : 0.4);
      gimbalA.rotation.y += dt * (activeState === "thinking" ? 1.45 : 0.58) * speedMult;
      gimbalB.rotation.y = Math.cos(elapsed * 0.85) * (activeState === "thinking" ? 0.85 : 0.35);
      gimbalB.rotation.x -= dt * (activeState === "thinking" ? 1.3 : 0.48) * speedMult;

      const posAttr = pGeo.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < pCount; i++) {
        pBaseAngles[i] += dt * (0.14 + (i % 5) * 0.04) * speedMult;
        const r = pRadii[i] + Math.sin(elapsed * 1.4 + i) * 0.06 + smoothedAudio * 0.18 + burstImpulse * 0.4;
        arr[i * 3] = Math.cos(pBaseAngles[i]) * r;
        arr[i * 3 + 1] = Math.sin(pBaseAngles[i]) * r;
        arr[i * 3 + 2] = pHeights[i] + Math.cos(elapsed + i * 0.5) * 0.08;
      }
      posAttr.needsUpdate = true;

      // Apply touch orbit inertia
      if (!dragging) {
        rotX += velX;
        rotY += velY;
        velX *= Math.pow(0.08, dt);
        velY *= Math.pow(0.08, dt);
        rotX = THREE.MathUtils.clamp(rotX, -Math.PI * 0.45, Math.PI * 0.45);
        // Gentle slow drift back toward facing forward only if almost completely stopped
        if (Math.abs(velX) < 0.0005 && Math.abs(velY) < 0.0005) {
          rotY = THREE.MathUtils.damp(rotY, Math.sin(now * 0.00045) * 0.18, 0.35, dt);
          rotX = THREE.MathUtils.damp(rotX, Math.cos(now * 0.00038) * 0.08, 0.35, dt);
        }
      }

      root.rotation.x = rotX;
      root.rotation.y = rotY;
      const aspectScale = camera.aspect < 1 ? 1 / Math.max(0.62, camera.aspect) : 1;
      const desiredZ = Math.min(11.5, targetZoom * aspectScale);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredZ, 8, dt);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("pointercancel", onPointerUp);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("webglcontextlost", onLost);
      el.removeEventListener("webglcontextrestored", onRestored);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else if (mat) {
          mat.dispose();
        }
      });
      glowTex.dispose();
      dialTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (el.parentNode === container) {
        container.removeChild(el);
      }
      resetZoomRef.current = null;
    };
  }, []);

  if (contextLost) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="relative flex items-center justify-center rounded-full border border-white/15 bg-[#0D0F14] transition-transform hover:scale-[1.02]"
        style={fullBleed ? { width: "100%", height: "100%" } : { width: size, height: size }}
        aria-label="SPIDER Reactor fallback control"
      >
        <div
          className="h-28 w-28 rounded-full opacity-80"
          style={{
            background: `radial-gradient(circle, ${accentHex} 0%, transparent 72%)`,
          }}
        />
        <span className="absolute font-display text-xs tracking-widest text-white/80">
          SPIDER V10
        </span>
      </button>
    );
  }

  const wrapperClass = isFullscreenZoom
    ? `fixed inset-0 z-50 bg-[#040507] select-none ${interactive ? "cursor-grab active:cursor-grabbing" : ""}`
    : fullBleed
      ? `relative h-full w-full select-none ${interactive ? "cursor-grab active:cursor-grabbing" : ""}`
      : `relative select-none ${interactive ? "cursor-grab active:cursor-grabbing" : ""}`;

  const wrapperStyle =
    isFullscreenZoom || fullBleed
      ? undefined
      : { width: size, height: size, maxWidth: "100%", maxHeight: "100%" };

  return (
    <div
      className={wrapperClass}
      style={wrapperStyle}
      aria-label={`SPIDER 3D Reactor — ${state}. Drag to rotate, scroll or pinch to zoom, tap to pulse.`}
    >
      <div ref={mountRef} className="h-full w-full" />
      {isFullscreenZoom && (
        <button
          type="button"
          onClick={() => resetZoomRef.current?.()}
          className="fixed right-5 top-5 z-50 rounded-full border border-white/20 bg-black/55 px-4 py-1.5 text-xs font-medium text-white/90 transition-colors hover:border-white/40 hover:text-white"
        >
          Exit Fullscreen
        </button>
      )}
    </div>
  );
};

export const SpiderReactor3D = memo(SpiderReactor3DImpl);
