import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  KeyRound,
  Layers,
  Maximize2,
  Move,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCw,
  Save,
  Sliders,
  Square,
  Trash2,
  Video,
} from "lucide-react";
import { detectSoftwareWebGLSync } from "../services/hardware";
import {
  EASING_OPTIONS,
  LIGHTING_OPTIONS,
  PRIMITIVE_CATALOG,
  type AnimProject,
  type EasingType,
  type LightingPreset,
  type PrimitiveKind,
  type SceneObject,
  type Vec3,
} from "./animator/types";
import {
  applyMaterialProps,
  buildSceneObjectGroup,
  createContactShadowTexture,
  createStudioFloorTexture,
  disposeGroup,
  sampleObjectTransform,
} from "./animator/geometry";
import { applyQuickMotion, createPresetProject, PRESET_LIST } from "./animator/presets";
import {
  deleteSavedAnimProject,
  exportProjectToBlenderPython,
  loadSavedAnimProjects,
  saveAnimProject,
  triggerBlobDownload,
} from "./animator/exporters";

interface AnimatorPanelProps {
  accentHex: string;
}

type DockTab = "timeline" | "objects" | "inspector" | "projects";
type GizmoMode = "translate" | "rotate" | "scale";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

// Pre-allocated scratch helpers (zero GC inside render loop)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _ndc = new THREE.Vector2();

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

const COLOR_SWATCHES = [
  "#cbd5e1",
  "#e62429",
  "#38bdf8",
  "#f59e0b",
  "#10b981",
  "#a855f7",
  "#f8fafc",
  "#334155",
];

export const AnimatorPanel: React.FC<AnimatorPanelProps> = ({ accentHex }) => {
  const [project, setProject] = useState<AnimProject>(() => createPresetProject("reactor-showcase"));
  const [savedProjects, setSavedProjects] = useState<AnimProject[]>(() => loadSavedAnimProjects());
  const [selectedId, setSelectedId] = useState<string | null>("reactor-1");
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [looping, setLooping] = useState(true);
  const [autoKey, setAutoKey] = useState(false);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>("translate");
  const [dockTab, setDockTab] = useState<DockTab>("timeline");
  const [dockOpen, setDockOpen] = useState(true);
  const [newEasing, setNewEasing] = useState<EasingType>("easeInOut");
  const [recording, setRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const objectGroupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.HemisphereLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const isSoftwareGlRef = useRef(false);

  const projectRef = useRef(project);
  const selectedIdRef = useRef(selectedId);
  const currentTimeRef = useRef(currentTime);
  const isPlayingRef = useRef(isPlaying);
  const loopingRef = useRef(looping);
  const autoKeyRef = useRef(autoKey);
  const newEasingRef = useRef(newEasing);
  const isDraggingGizmoRef = useRef(false);
  const camTransitionRef = useRef(false);
  const requestRenderRef = useRef<() => void>(() => {});
  const lastUiTimeSyncRef = useRef(0);
  const recordingCancelRef = useRef<(() => void) | null>(null);

  projectRef.current = project;
  selectedIdRef.current = selectedId;
  isPlayingRef.current = isPlaying;
  loopingRef.current = looping;
  autoKeyRef.current = autoKey;
  newEasingRef.current = newEasing;

  const selectedObject = useMemo(
    () => project.objects.find((o) => o.id === selectedId) ?? null,
    [project.objects, selectedId]
  );

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Apply transforms for all objects at time t
  const applyTransformsAtTime = useCallback((t: number) => {
    const groups = objectGroupsRef.current;
    for (const obj of projectRef.current.objects) {
      const grp = groups.get(obj.id);
      if (!grp) continue;
      grp.visible = obj.visible;
      const sample = sampleObjectTransform(obj, t);
      grp.position.set(sample.position[0], sample.position[1], sample.position[2]);
      grp.rotation.set(
        sample.rotation[0] * DEG2RAD,
        sample.rotation[1] * DEG2RAD,
        sample.rotation[2] * DEG2RAD
      );
      grp.scale.set(sample.scale[0], sample.scale[1], sample.scale[2]);
    }
  }, []);

  // Upsert keyframe for an object at a specific timestamp
  const upsertKeyframe = useCallback(
    (
      objId: string,
      time: number,
      position: Vec3,
      rotation: Vec3,
      scale: Vec3,
      easing: EasingType
    ) => {
      const snapped = round2(Math.max(0, Math.min(projectRef.current.duration, time)));
      setProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        objects: prev.objects.map((o) => {
          if (o.id !== objId) return o;
          const idx = o.keyframes.findIndex((k) => Math.abs(k.time - snapped) < 0.08);
          const nextKf = {
            id: idx >= 0 ? o.keyframes[idx].id : crypto.randomUUID(),
            time: snapped,
            position: [round2(position[0]), round2(position[1]), round2(position[2])] as Vec3,
            rotation: [round1(rotation[0]), round1(rotation[1]), round1(rotation[2])] as Vec3,
            scale: [round2(scale[0]), round2(scale[1]), round2(scale[2])] as Vec3,
            easing,
          };
          const list =
            idx >= 0
              ? o.keyframes.map((k, i) => (i === idx ? nextKf : k))
              : [...o.keyframes, nextKf];
          list.sort((a, b) => a.time - b.time);
          return { ...o, position: nextKf.position, rotation: nextKf.rotation, scale: nextKf.scale, keyframes: list };
        }),
      }));
    },
    []
  );

  // Sync Three.js scene objects whenever project.objects structure or materials change
  const syncSceneObjects = useCallback(() => {
    const scene = sceneRef.current;
    const transform = transformRef.current;
    if (!scene) return;

    const groups = objectGroupsRef.current;
    const activeIds = new Set(project.objects.map((o) => o.id));

    for (const [id, grp] of groups.entries()) {
      if (!activeIds.has(id)) {
        if (transform?.object === grp) transform.detach();
        scene.remove(grp);
        disposeGroup(grp);
        groups.delete(id);
      }
    }

    for (const def of project.objects) {
      let grp = groups.get(def.id);
      if (!grp || grp.userData.kind !== def.kind) {
        if (grp) {
          if (transform?.object === grp) transform.detach();
          scene.remove(grp);
          disposeGroup(grp);
        }
        grp = buildSceneObjectGroup(def, isSoftwareGlRef.current);
        scene.add(grp);
        groups.set(def.id, grp);
      } else {
        applyMaterialProps(grp, def);
      }
      grp.visible = def.visible;
    }

    applyTransformsAtTime(currentTimeRef.current);

    if (transform) {
      const selGrp = selectedId ? groups.get(selectedId) : undefined;
      if (selGrp && selGrp.visible) {
        if (transform.object !== selGrp) transform.attach(selGrp);
      } else {
        transform.detach();
      }
    }

    requestRenderRef.current();
  }, [applyTransformsAtTime, project.objects, selectedId]);

  useEffect(() => {
    syncSceneObjects();
  }, [syncSceneObjects]);

  // Apply lighting preset
  const applyLighting = useCallback((preset: LightingPreset) => {
    const scene = sceneRef.current;
    const key = keyLightRef.current;
    const fill = fillLightRef.current;
    const rim = rimLightRef.current;
    const floorMat = floorMatRef.current;
    const renderer = rendererRef.current;
    if (!scene || !key || !fill || !rim || !floorMat || !renderer) return;

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    if (floorMat.map) floorMat.map.dispose();

    if (preset === "studio-day") {
      scene.background = new THREE.Color("#d9e1ea");
      scene.fog = new THREE.FogExp2("#d9e1ea", 0.045);
      key.color.set("#fff7ed");
      key.intensity = 2.6;
      fill.color.set("#e0f2fe");
      fill.groundColor.set("#94a3b8");
      fill.intensity = 1.15;
      rim.color.set("#bae6fd");
      rim.intensity = 1.2;
      floorMat.map = createStudioFloorTexture(true, maxAniso);
      floorMat.roughness = 0.72;
      floorMat.metalness = 0.08;
    } else if (preset === "cyber-red") {
      scene.background = new THREE.Color("#0b0507");
      scene.fog = new THREE.FogExp2("#0b0507", 0.068);
      key.color.set("#ffd6d9");
      key.intensity = 2.5;
      fill.color.set("#60a5fa");
      fill.groundColor.set("#1a090d");
      fill.intensity = 0.65;
      rim.color.set("#e62429");
      rim.intensity = 2.8;
      floorMat.map = createStudioFloorTexture(false, maxAniso);
      floorMat.roughness = 0.45;
      floorMat.metalness = 0.45;
    } else {
      scene.background = new THREE.Color("#07090d");
      scene.fog = new THREE.FogExp2("#07090d", 0.06);
      key.color.set("#fff5e6");
      key.intensity = 2.7;
      fill.color.set("#93c5fd");
      fill.groundColor.set("#0f172a");
      fill.intensity = 0.72;
      rim.color.set("#e62429");
      rim.intensity = 1.75;
      floorMat.map = createStudioFloorTexture(false, maxAniso);
      floorMat.roughness = 0.55;
      floorMat.metalness = 0.35;
    }
    floorMat.needsUpdate = true;
    requestRenderRef.current();
  }, []);

  useEffect(() => {
    applyLighting(project.lighting);
  }, [applyLighting, project.lighting]);

  // Sync gizmo mode
  useEffect(() => {
    const transform = transformRef.current;
    if (!transform) return;
    transform.setMode(gizmoMode);
    requestRenderRef.current();
  }, [gizmoMode]);

  // Initialize Three.js WebGL stage ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGLSync();
    isSoftwareGlRef.current = isSoftwareGl;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#07090d");
    scene.fog = new THREE.FogExp2("#07090d", 0.06);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 260);
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 80);
    camera.position.set(5.4, 3.6, 6.2);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    container.appendChild(renderer.domElement);

    // Mandatory RoomEnvironment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // 3-point warm/cool studio rig
    const fillLight = new THREE.HemisphereLight("#93c5fd", "#0f172a", 0.72);
    scene.add(fillLight);
    fillLightRef.current = fillLight;

    const keyLight = new THREE.DirectionalLight("#fff5e6", 2.7);
    keyLight.position.set(5.5, 8.5, 5.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -7;
      keyLight.shadow.camera.right = 7;
      keyLight.shadow.camera.top = 7;
      keyLight.shadow.camera.bottom = -7;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight("#e62429", 1.75);
    rimLight.position.set(-5.5, 4.0, -5.5);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    // Ground floor with polygonOffset + contact shadow plane
    const floorTex = createStudioFloorTexture(false, renderer.capabilities.getMaxAnisotropy());
    const floorGeo = new THREE.PlaneGeometry(42, 42);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.55,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    floorMatRef.current = floorMat;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);

    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(6.5, 6.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.004;
    scene.add(shadowPlane);

    // OrbitControls
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.06;
    orbit.target.set(0, 1.0, 0);
    orbit.minDistance = 2.0;
    orbit.maxDistance = 26;
    orbit.maxPolarAngle = Math.PI * 0.495;
    orbit.update();
    orbitRef.current = orbit;

    orbit.addEventListener("start", () => {
      camTransitionRef.current = false;
    });

    // TransformControls (Three.js r169+ requires getHelper())
    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.8);
    transform.setMode("translate");
    const helper = transform.getHelper();
    scene.add(helper);
    transformRef.current = transform;

    transform.addEventListener("dragging-changed", (evt) => {
      const dragging = Boolean(evt.value);
      isDraggingGizmoRef.current = dragging;
      orbit.enabled = !dragging;
      if (dragging) {
        setIsPlaying(false);
      } else if (transform.object) {
        const objId = String(transform.object.userData.animObjectId || "");
        if (objId) {
          const p: Vec3 = [
            round2(transform.object.position.x),
            round2(transform.object.position.y),
            round2(transform.object.position.z),
          ];
          const r: Vec3 = [
            round1(transform.object.rotation.x * RAD2DEG),
            round1(transform.object.rotation.y * RAD2DEG),
            round1(transform.object.rotation.z * RAD2DEG),
          ];
          const s: Vec3 = [
            round2(transform.object.scale.x),
            round2(transform.object.scale.y),
            round2(transform.object.scale.z),
          ];
          if (autoKeyRef.current) {
            upsertKeyframe(objId, currentTimeRef.current, p, r, s, newEasingRef.current);
            showNotice(`Keyframe saved at ${currentTimeRef.current.toFixed(2)}s`);
          } else {
            setProject((prev) => ({
              ...prev,
              objects: prev.objects.map((o) =>
                o.id === objId ? { ...o, position: p, rotation: r, scale: s } : o
              ),
            }));
          }
        }
      }
      requestRenderRef.current();
    });

    transform.addEventListener("change", () => {
      requestRenderRef.current();
    });

    // Raycasting click-to-select (ignoring drag gestures)
    const raycaster = new THREE.Raycaster();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (isDraggingGizmoRef.current) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_ndc, camera);
      const targets: THREE.Object3D[] = Array.from(objectGroupsRef.current.values()).filter(
        (g) => g.visible
      );
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const hitId = String(hits[0].object.userData.animObjectId || "");
        if (hitId) {
          setSelectedId(hitId);
          setDockTab((prev) => (prev === "projects" ? "inspector" : prev));
        }
      }
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    // Pre-build initial project objects & compile shaders on GPU
    for (const def of projectRef.current.objects) {
      const grp = buildSceneObjectGroup(def, isSoftwareGl);
      scene.add(grp);
      objectGroupsRef.current.set(def.id, grp);
    }
    applyTransformsAtTime(0);
    const initSel = selectedIdRef.current
      ? objectGroupsRef.current.get(selectedIdRef.current)
      : undefined;
    if (initSel) transform.attach(initSel);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Frame scheduler with software WebGL afterDraw pacing
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTickMs = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function drawFrame(nowMs: number) {
      const dt = Math.min(0.1, (nowMs - lastTickMs) / 1000);
      lastTickMs = nowMs;

      if (camTransitionRef.current) {
        const lambda = 7;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, lambda, dt);
        orbit.target.x = THREE.MathUtils.damp(orbit.target.x, _camGoalTarget.x, lambda, dt);
        orbit.target.y = THREE.MathUtils.damp(orbit.target.y, _camGoalTarget.y, lambda, dt);
        orbit.target.z = THREE.MathUtils.damp(orbit.target.z, _camGoalTarget.z, lambda, dt);
        if (
          camera.position.distanceTo(_camGoalPos) < 0.03 &&
          orbit.target.distanceTo(_camGoalTarget) < 0.03
        ) {
          camTransitionRef.current = false;
        }
      }

      if (isPlayingRef.current && !isDraggingGizmoRef.current) {
        const dur = Math.max(1, projectRef.current.duration);
        let nextT = currentTimeRef.current + dt;
        if (nextT >= dur) {
          if (loopingRef.current) {
            nextT = nextT % dur;
          } else {
            nextT = dur;
            setIsPlaying(false);
          }
        }
        currentTimeRef.current = nextT;
        applyTransformsAtTime(nextT);
        if (nowMs - lastUiTimeSyncRef.current > 65) {
          lastUiTimeSyncRef.current = nowMs;
          setCurrentTime(nextT);
        }
      }

      orbit.update();
      renderer.render(scene, camera);
    }

    function requestRender() {
      if (disposed || isPlayingRef.current) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((nowMs) => {
        if (disposed) return;
        renderDirty = false;
        drawFrame(nowMs);
        const done = () => {
          renderBusy = false;
          if (renderDirty || camTransitionRef.current) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }
    requestRenderRef.current = requestRender;

    orbit.addEventListener("change", requestRender);

    function loop(nowMs: number) {
      if (disposed) return;
      drawFrame(nowMs);
      if (isPlayingRef.current || camTransitionRef.current) {
        if (isSoftwareGl) {
          afterDraw(() => loop(performance.now()));
        } else {
          frameId = requestAnimationFrame(loop);
        }
      }
    }

    // Start loop initially if playing, otherwise render once
    if (isPlayingRef.current) {
      if (isSoftwareGl) {
        drawFrame(performance.now());
        afterDraw(() => loop(performance.now()));
      } else {
        frameId = requestAnimationFrame(loop);
      }
    } else {
      requestRender();
    }

    // Bridge for play/pause transitions
    const restartInterval = {
      running: isPlayingRef.current,
      sync: () => {
        if (disposed) return;
        if (isPlayingRef.current && !restartInterval.running) {
          restartInterval.running = true;
          lastTickMs = performance.now();
          frameId = requestAnimationFrame(loop);
        } else if (!isPlayingRef.current && restartInterval.running) {
          restartInterval.running = false;
          requestRender();
        }
      },
    };
    const watchPlay = window.setInterval(restartInterval.sync, 120);

    // Resize observer
    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    return () => {
      disposed = true;
      window.clearInterval(watchPlay);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      recordingCancelRef.current?.();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      orbit.dispose();
      transform.dispose();
      scene.remove(helper);
      for (const grp of objectGroupsRef.current.values()) {
        disposeGroup(grp);
      }
      objectGroupsRef.current.clear();
      floorGeo.dispose();
      floorMat.map?.dispose();
      floorMat.dispose();
      shadowGeo.dispose();
      shadowTex.dispose();
      shadowMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcuts for Animator (Space, G, R, S)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key.toLowerCase() === "g") {
        setGizmoMode("translate");
      } else if (e.key.toLowerCase() === "r") {
        setGizmoMode("rotate");
      } else if (e.key.toLowerCase() === "s") {
        setGizmoMode("scale");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const scrubTo = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(project.duration, time));
      currentTimeRef.current = clamped;
      setCurrentTime(clamped);
      setIsPlaying(false);
      applyTransformsAtTime(clamped);
      requestRenderRef.current();
    },
    [applyTransformsAtTime, project.duration]
  );

  const setCameraPreset = (preset: "iso" | "front" | "side" | "top") => {
    _camGoalTarget.set(0, 1.0, 0);
    if (preset === "front") _camGoalPos.set(0, 2.0, 7.6);
    else if (preset === "side") _camGoalPos.set(7.6, 2.0, 0);
    else if (preset === "top") _camGoalPos.set(0, 9.2, 0.8);
    else _camGoalPos.set(5.4, 3.6, 6.2);
    camTransitionRef.current = true;
    requestRenderRef.current();
  };

  const addObject = (kind: PrimitiveKind) => {
    const meta = PRIMITIVE_CATALOG.find((p) => p.kind === kind);
    const id = `${kind}-${Date.now().toString(36)}`;
    const offset = ((project.objects.length % 4) - 1.5) * 1.1;
    const isComposite = meta?.category === "Composite";
    const newObj: SceneObject = {
      id,
      name: `${meta?.label ?? kind} ${project.objects.length + 1}`,
      kind,
      color: kind === "reactor" ? "#cbd5e1" : isComposite ? "#94a3b8" : accentHex,
      metalness: isComposite ? 0.82 : 0.45,
      roughness: isComposite ? 0.25 : 0.35,
      emissive: accentHex,
      emissiveIntensity: kind === "reactor" || kind === "drone" ? 1.8 : 0.25,
      visible: true,
      position: [project.objects.length === 0 ? 0 : round2(offset), 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      keyframes: [],
    };
    setProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      objects: [...prev.objects, newObj],
    }));
    setSelectedId(id);
    setDockTab("inspector");
    showNotice(`Added ${newObj.name}`);
  };

  const duplicateSelected = () => {
    if (!selectedObject) return;
    const id = `${selectedObject.kind}-${Date.now().toString(36)}`;
    const clone: SceneObject = {
      ...selectedObject,
      id,
      name: `${selectedObject.name} Copy`,
      position: [
        round2(selectedObject.position[0] + 1.4),
        selectedObject.position[1],
        selectedObject.position[2],
      ],
      keyframes: selectedObject.keyframes.map((k) => ({
        ...k,
        id: crypto.randomUUID(),
        position: [round2(k.position[0] + 1.4), k.position[1], k.position[2]] as Vec3,
      })),
    };
    setProject((prev) => ({ ...prev, objects: [...prev.objects, clone] }));
    setSelectedId(id);
    showNotice(`Duplicated ${selectedObject.name}`);
  };

  const deleteSelected = () => {
    if (!selectedObject) return;
    const remaining = project.objects.filter((o) => o.id !== selectedObject.id);
    setProject((prev) => ({ ...prev, objects: remaining }));
    setSelectedId(remaining[0]?.id ?? null);
    showNotice(`Removed ${selectedObject.name}`);
  };

  const updateSelectedProp = (patch: Partial<SceneObject>) => {
    if (!selectedId) return;
    setProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      objects: prev.objects.map((o) => (o.id === selectedId ? { ...o, ...patch } : o)),
    }));
  };

  const addKeyframeAtPlayhead = () => {
    if (!selectedId) {
      showNotice("Select an object first.");
      return;
    }
    const grp = objectGroupsRef.current.get(selectedId);
    if (!grp) return;
    upsertKeyframe(
      selectedId,
      currentTimeRef.current,
      [grp.position.x, grp.position.y, grp.position.z],
      [grp.rotation.x * RAD2DEG, grp.rotation.y * RAD2DEG, grp.rotation.z * RAD2DEG],
      [grp.scale.x, grp.scale.y, grp.scale.z],
      newEasing
    );
    showNotice(`Keyframe added at ${currentTimeRef.current.toFixed(2)}s`);
  };

  const deleteKeyframeById = (kfId: string) => {
    if (!selectedId) return;
    setProject((prev) => ({
      ...prev,
      objects: prev.objects.map((o) =>
        o.id === selectedId
          ? { ...o, keyframes: o.keyframes.filter((k) => k.id !== kfId) }
          : o
      ),
    }));
  };

  const handleLoadPreset = (presetId: string) => {
    const next = createPresetProject(presetId);
    setProject(next);
    setSelectedId(next.objects[1]?.id ?? next.objects[0]?.id ?? null);
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setIsPlaying(true);
    showNotice(`Loaded preset: ${next.name}`);
  };

  const handleSaveProject = () => {
    const list = saveAnimProject(project);
    setSavedProjects(list);
    showNotice(`Saved "${project.name}" locally`);
  };

  const handleExportBlender = () => {
    const script = exportProjectToBlenderPython(project);
    const filename = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "_") || "spider_anim"}.py`;
    triggerBlobDownload(new Blob([script], { type: "text/x-python" }), filename);
    showNotice(`Downloaded ${filename} for Blender 3.6–4.x`);
  };

  const handleExportVideo = () => {
    const renderer = rendererRef.current;
    const transform = transformRef.current;
    if (!renderer || recording) return;

    const canvas = renderer.domElement;
    if (typeof canvas.captureStream !== "function" || typeof MediaRecorder === "undefined") {
      showNotice("WebM video recording is not supported in this browser. Use Chrome or Edge.");
      return;
    }

    const mimeCandidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";

    // Hide transform gizmo during video recording for a clean render
    const prevAttached = transform?.object ?? null;
    transform?.detach();

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: BlobPart[] = [];

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const durationMs = Math.max(1000, project.duration * 1000);
    const startMs = performance.now();
    let stopped = false;

    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(progTimer);
      setRecording(false);
      setRecordProgress(0);
      if (prevAttached) transform?.attach(prevAttached);
      stream.getTracks().forEach((t) => t.stop());
      recordingCancelRef.current = null;
    };

    recorder.onstop = () => {
      cleanup();
      if (chunks.length > 0) {
        const blob = new Blob(chunks, { type: "video/webm" });
        const filename = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "_") || "spider_animation"}.webm`;
        triggerBlobDownload(blob, filename);
        showNotice(`Exported ${filename}`);
      }
    };

    recordingCancelRef.current = () => {
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // ignore
      }
      cleanup();
    };

    // Rewind to t=0 and play full duration
    currentTimeRef.current = 0;
    setCurrentTime(0);
    applyTransformsAtTime(0);
    setLooping(false);
    setIsPlaying(true);
    setRecording(true);
    setRecordProgress(0);
    recorder.start(100);

    const progTimer = window.setInterval(() => {
      const elapsed = performance.now() - startMs;
      setRecordProgress(Math.min(100, Math.round((elapsed / durationMs) * 100)));
      if (elapsed >= durationMs + 120) {
        window.clearInterval(progTimer);
        if (recorder.state !== "inactive") recorder.stop();
        setLooping(true);
      }
    }, 100);
  };

  const applyMotionPreset = (motion: "spin" | "hover" | "bounce" | "pulse" | "orbit") => {
    if (!selectedObject) {
      showNotice("Select an object first.");
      return;
    }
    const updated = applyQuickMotion(selectedObject, motion, project.duration);
    setProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      objects: prev.objects.map((o) => (o.id === selectedObject.id ? updated : o)),
    }));
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setIsPlaying(true);
    showNotice(`Applied "${motion}" animation to ${selectedObject.name}`);
  };

  const selectedSample = selectedObject
    ? sampleObjectTransform(selectedObject, currentTime)
    : null;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#060709]">
      {/* Dedicated isolated WebGL canvas container (zero sibling overlay reflows) */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Top minimal studio bar */}
      <div className="pointer-events-none relative z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-white/12 bg-[#0b0e14]/92 px-3 py-1.5">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-sm"
            style={{ backgroundColor: accentHex }}
          />
          <input
            type="text"
            value={project.name}
            onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }))}
            aria-label="Project name"
            className="w-36 bg-transparent font-display text-xs font-semibold tracking-wide text-white focus:outline-none sm:w-44"
          />
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) handleLoadPreset(e.target.value);
            }}
            aria-label="Load preset scene"
            className="rounded border border-white/10 bg-[#141923] px-2 py-0.5 text-[11px] text-[#C7CCD6] focus:outline-none"
          >
            <option value="">Presets…</option>
            {PRESET_LIST.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <div className="hidden items-center gap-0.5 rounded-lg border border-white/12 bg-[#0b0e14]/92 p-0.5 sm:flex">
            {LIGHTING_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setProject((p) => ({ ...p, lighting: opt.id }))}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  project.lighting === opt.id
                    ? "bg-white/14 text-white"
                    : "text-[#8E95A4] hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSaveProject}
            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#0b0e14]/92 px-2.5 py-1.5 text-[11px] font-medium text-[#E6E9EF] hover:border-white/25"
            title="Save project locally"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Save</span>
          </button>

          <button
            type="button"
            onClick={handleExportBlender}
            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#0b0e14]/92 px-2.5 py-1.5 text-[11px] font-medium text-[#E6E9EF] hover:border-white/25"
            title="Export runnable Blender Python script"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Blender .py</span>
          </button>

          <button
            type="button"
            onClick={handleExportVideo}
            disabled={recording}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: accentHex }}
          >
            <Video className="h-3.5 w-3.5" />
            {recording ? `Recording ${recordProgress}%` : "Export WebM"}
          </button>
        </div>
      </div>

      {notice && (
        <div className="pointer-events-none fixed right-4 top-16 z-30 rounded-lg border border-white/15 bg-[#0f131b]/95 px-3 py-1.5 text-xs text-white shadow-lg">
          {notice}
        </div>
      )}

      {/* Spacer keeps center 100% open for 3D scene */}
      <div className="pointer-events-none flex-1" />

      {/* Unified Collapsible Bottom Dock */}
      <div className="pointer-events-none relative z-20 flex flex-col items-center px-2 pb-2.5 sm:px-4 sm:pb-3.5">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/12 bg-[#0b0e14]/94 px-3 py-1 text-[11px] font-medium text-[#C7CCD6] hover:text-white"
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          {dockOpen ? "Hide Studio Dock" : "Show Studio Dock"}
        </button>

        {dockOpen && (
          <div className="pointer-events-auto w-full max-w-[980px] rounded-xl border border-white/14 bg-[#0b0e14]/95 p-3 shadow-2xl">
            {/* Dock Tabs + Quick Gizmo/Camera Bar */}
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "timeline", label: "Timeline", icon: KeyRound },
                    { id: "objects", label: `Scene (${project.objects.length})`, icon: Layers },
                    { id: "inspector", label: "Inspector", icon: Sliders },
                    { id: "projects", label: "Projects", icon: FolderOpen },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDockTab(id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      dockTab === id
                        ? "bg-white/14 text-white"
                        : "text-[#8E95A4] hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" style={dockTab === id ? { color: accentHex } : undefined} />
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Gizmo Modes */}
                <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#121721] p-0.5">
                  <button
                    type="button"
                    onClick={() => setGizmoMode("translate")}
                    title="Move (G)"
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${
                      gizmoMode === "translate" ? "bg-white/16 text-white" : "text-[#8E95A4]"
                    }`}
                  >
                    <Move className="h-3 w-3" />
                    <span className="hidden md:inline">Move</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGizmoMode("rotate")}
                    title="Rotate (R)"
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${
                      gizmoMode === "rotate" ? "bg-white/16 text-white" : "text-[#8E95A4]"
                    }`}
                  >
                    <RotateCw className="h-3 w-3" />
                    <span className="hidden md:inline">Rotate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGizmoMode("scale")}
                    title="Scale (S)"
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${
                      gizmoMode === "scale" ? "bg-white/16 text-white" : "text-[#8E95A4]"
                    }`}
                  >
                    <Maximize2 className="h-3 w-3" />
                    <span className="hidden md:inline">Scale</span>
                  </button>
                </div>

                {/* Camera Presets */}
                <div className="hidden items-center gap-0.5 rounded-md border border-white/10 bg-[#121721] p-0.5 md:flex">
                  <Camera className="mx-1 h-3 w-3 text-[#64748b]" />
                  {(["iso", "front", "side", "top"] as const).map((cam) => (
                    <button
                      key={cam}
                      type="button"
                      onClick={() => setCameraPreset(cam)}
                      className="rounded px-1.5 py-0.5 text-[10px] uppercase text-[#9AA1B0] hover:bg-white/10 hover:text-white"
                    >
                      {cam}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* TAB 1: Timeline */}
            {dockTab === "timeline" && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white"
                      style={{ backgroundColor: accentHex }}
                      title="Play / Pause (Space)"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => scrubTo(0)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-[#141923] text-[#C7CCD6] hover:text-white"
                      title="Stop & return to 0s"
                    >
                      <Square className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLooping((l) => !l)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                        looping
                          ? "border-white/25 bg-white/12 text-white"
                          : "border-white/10 bg-[#141923] text-[#6B7280]"
                      }`}
                      title="Loop playback"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                    </button>
                    <span className="ml-1 font-mono text-xs tabular-nums text-[#E6E9EF]">
                      {currentTime.toFixed(2)}s / {project.duration.toFixed(1)}s
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={project.duration}
                      onChange={(e) => {
                        const d = Number(e.target.value);
                        setProject((p) => ({ ...p, duration: d }));
                        if (currentTime > d) scrubTo(d);
                      }}
                      className="rounded border border-white/10 bg-[#141923] px-2 py-1 text-[11px] text-[#C7CCD6]"
                    >
                      {[3, 5, 6, 8, 10, 12, 15].map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}s
                        </option>
                      ))}
                    </select>

                    <select
                      value={newEasing}
                      onChange={(e) => setNewEasing(e.target.value as EasingType)}
                      className="rounded border border-white/10 bg-[#141923] px-2 py-1 text-[11px] text-[#C7CCD6]"
                      title="Keyframe easing curve"
                    >
                      {EASING_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setAutoKey((a) => !a)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                        autoKey
                          ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                          : "border-white/10 bg-[#141923] text-[#9AA1B0]"
                      }`}
                    >
                      Auto-Key {autoKey ? "On" : "Off"}
                    </button>

                    <button
                      type="button"
                      onClick={addKeyframeAtPlayhead}
                      className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/18"
                    >
                      <KeyRound className="h-3 w-3" style={{ color: accentHex }} />
                      + Keyframe
                    </button>
                  </div>
                </div>

                {/* Scrubber Track with Keyframe Diamonds */}
                <div className="relative flex flex-col gap-1">
                  <div className="relative h-8 rounded-lg border border-white/10 bg-[#121620] px-2">
                    {/* Track line */}
                    <div className="pointer-events-none absolute inset-x-3 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/10" />
                    {/* Progress fill */}
                    <div
                      className="pointer-events-none absolute left-3 top-1/2 h-1 -translate-y-1/2 rounded-full"
                      style={{
                        width: `calc(${(currentTime / Math.max(0.1, project.duration)) * 100}% - 12px)`,
                        backgroundColor: accentHex,
                        minWidth: "0px",
                      }}
                    />
                    {/* Keyframe diamonds for selected object */}
                    {selectedObject?.keyframes.map((kf) => {
                      const pct = Math.max(0, Math.min(100, (kf.time / project.duration) * 100));
                      return (
                        <button
                          key={kf.id}
                          type="button"
                          onClick={() => scrubTo(kf.time)}
                          title={`Keyframe @ ${kf.time.toFixed(2)}s (${kf.easing})`}
                          className="absolute top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-white bg-amber-400 transition-transform hover:scale-125"
                          style={{ left: `calc(12px + ${pct}% * (100% - 24px) / 100%)` }}
                        />
                      );
                    })}
                    <input
                      type="range"
                      min={0}
                      max={project.duration}
                      step={0.02}
                      value={currentTime}
                      onChange={(e) => scrubTo(Number(e.target.value))}
                      aria-label="Timeline scrubber"
                      className="relative z-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#7F8694]">
                    <span>
                      Selected:{" "}
                      <span className="font-medium text-[#E6E9EF]">
                        {selectedObject?.name ?? "None — click any 3D object"}
                      </span>
                      {selectedObject ? ` · ${selectedObject.keyframes.length} keyframes` : ""}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="hidden sm:inline text-[#5D6472]">Quick Animate:</span>
                      {(["spin", "hover", "bounce", "pulse", "orbit"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => applyMotionPreset(m)}
                          disabled={!selectedObject}
                          className="rounded border border-white/10 bg-[#141923] px-1.5 py-0.5 text-[10px] capitalize text-[#C7CCD6] hover:border-white/25 hover:text-white disabled:opacity-40"
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Scene Objects & Add Library */}
            {dockTab === "objects" && (
              <div className="grid max-h-56 gap-3 overflow-y-auto spider-scrollbar md:grid-cols-[1.1fr_1fr]">
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-[#8E95A4]">Add 3D Asset</p>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                    {PRIMITIVE_CATALOG.map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => addObject(item.kind)}
                        className="flex flex-col items-start rounded-lg border border-white/10 bg-[#121620] px-2.5 py-1.5 text-left transition-colors hover:border-white/30"
                      >
                        <span className="flex w-full items-center justify-between text-[11px] font-medium text-white">
                          {item.label}
                          <Plus className="h-3 w-3 text-[#7F8694]" />
                        </span>
                        <span className="text-[10px] text-[#6B7280]">{item.category}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-[11px] font-medium text-[#8E95A4]">Scene Hierarchy</p>
                    {selectedObject && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={duplicateSelected}
                          className="rounded border border-white/10 p-1 text-[#C7CCD6] hover:text-white"
                          title="Duplicate selected"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={deleteSelected}
                          className="rounded border border-red-500/30 p-1 text-red-400 hover:bg-red-500/15"
                          title="Delete selected"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    {project.objects.length === 0 ? (
                      <p className="rounded-lg border border-white/8 bg-[#121620] p-3 text-xs text-[#6B7280]">
                        Stage is empty. Add a 3D asset on the left.
                      </p>
                    ) : (
                      project.objects.map((obj) => (
                        <div
                          key={obj.id}
                          className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                            obj.id === selectedId
                              ? "border-white/30 bg-white/10 text-white"
                              : "border-white/8 bg-[#121620] text-[#B3BAC7] hover:border-white/20"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedId(obj.id)}
                            className="flex flex-1 items-center gap-2 text-left"
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-sm"
                              style={{ backgroundColor: obj.color }}
                            />
                            <span className="truncate font-medium">{obj.name}</span>
                            <span className="text-[10px] text-[#6B7280]">
                              {obj.keyframes.length} kf
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setProject((p) => ({
                                ...p,
                                objects: p.objects.map((o) =>
                                  o.id === obj.id ? { ...o, visible: !o.visible } : o
                                ),
                              }))
                            }
                            className="p-1 text-[#8E95A4] hover:text-white"
                            title={obj.visible ? "Hide" : "Show"}
                          >
                            {obj.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Inspector */}
            {dockTab === "inspector" && (
              <div className="max-h-56 overflow-y-auto spider-scrollbar">
                {!selectedObject || !selectedSample ? (
                  <p className="p-3 text-center text-xs text-[#8E95A4]">
                    Click an object in the 3D scene or Scene tab to edit materials, transforms, and keyframes.
                  </p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-3">
                    {/* Transform readout */}
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={selectedObject.name}
                        onChange={(e) => updateSelectedProp({ name: e.target.value })}
                        className="w-full rounded border border-white/12 bg-[#121620] px-2.5 py-1 text-xs font-medium text-white"
                      />
                      <div className="space-y-1.5 text-[11px] text-[#9AA1B0]">
                        {(["position", "rotation", "scale"] as const).map((field) => (
                          <div key={field} className="grid grid-cols-[54px_1fr_1fr_1fr] items-center gap-1">
                            <span className="capitalize">{field === "rotation" ? "Rot°" : field === "position" ? "Pos" : "Scale"}</span>
                            {[0, 1, 2].map((axis) => (
                              <input
                                key={axis}
                                type="number"
                                step={field === "rotation" ? 5 : 0.1}
                                value={
                                  field === "rotation"
                                    ? round1(selectedSample[field][axis])
                                    : round2(selectedSample[field][axis])
                                }
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (!Number.isFinite(val)) return;
                                  const nextVec = [...selectedSample[field]] as Vec3;
                                  nextVec[axis] = val;
                                  updateSelectedProp({ [field]: nextVec });
                                  if (autoKey) {
                                    upsertKeyframe(
                                      selectedObject.id,
                                      currentTime,
                                      field === "position" ? nextVec : selectedSample.position,
                                      field === "rotation" ? nextVec : selectedSample.rotation,
                                      field === "scale" ? nextVec : selectedSample.scale,
                                      newEasing
                                    );
                                  }
                                }}
                                className="w-full rounded border border-white/10 bg-[#121620] px-1.5 py-0.5 font-mono text-[11px] text-white"
                              />
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* PBR Material */}
                    <div className="space-y-2 text-[11px] text-[#9AA1B0]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateSelectedProp({ color: hex })}
                            className={`h-5 w-5 rounded border ${
                              selectedObject.color.toLowerCase() === hex.toLowerCase()
                                ? "border-white scale-110"
                                : "border-white/20"
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <input
                          type="color"
                          value={selectedObject.color}
                          onChange={(e) => updateSelectedProp({ color: e.target.value })}
                          className="h-5 w-7 cursor-pointer rounded border border-white/15 bg-transparent"
                          aria-label="Custom color"
                        />
                      </div>
                      <label className="flex items-center justify-between gap-2">
                        <span>Metalness ({selectedObject.metalness.toFixed(2)})</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedObject.metalness}
                          onChange={(e) => updateSelectedProp({ metalness: Number(e.target.value) })}
                          className="w-28"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-2">
                        <span>Roughness ({selectedObject.roughness.toFixed(2)})</span>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={selectedObject.roughness}
                          onChange={(e) => updateSelectedProp({ roughness: Number(e.target.value) })}
                          className="w-28"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-2">
                        <span>Glow ({selectedObject.emissiveIntensity.toFixed(1)})</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={selectedObject.emissive}
                            onChange={(e) => updateSelectedProp({ emissive: e.target.value })}
                            className="h-4 w-5 cursor-pointer rounded border border-white/15 bg-transparent"
                          />
                          <input
                            type="range"
                            min={0}
                            max={3}
                            step={0.1}
                            value={selectedObject.emissiveIntensity}
                            onChange={(e) =>
                              updateSelectedProp({ emissiveIntensity: Number(e.target.value) })
                            }
                            className="w-20"
                          />
                        </div>
                      </label>
                    </div>

                    {/* Keyframe List */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#8E95A4]">
                          Keyframes ({selectedObject.keyframes.length})
                        </span>
                        <button
                          type="button"
                          onClick={addKeyframeAtPlayhead}
                          className="rounded border border-white/15 bg-white/8 px-2 py-0.5 text-[10px] text-white"
                        >
                          + At {currentTime.toFixed(1)}s
                        </button>
                      </div>
                      <div className="max-h-28 space-y-1 overflow-y-auto spider-scrollbar">
                        {selectedObject.keyframes.length === 0 ? (
                          <p className="text-[11px] text-[#6B7280]">No keyframes yet.</p>
                        ) : (
                          selectedObject.keyframes.map((kf) => (
                            <div
                              key={kf.id}
                              className="flex items-center justify-between rounded border border-white/8 bg-[#121620] px-2 py-1 text-[11px]"
                            >
                              <button
                                type="button"
                                onClick={() => scrubTo(kf.time)}
                                className="font-mono text-[#E6E9EF] hover:text-white"
                              >
                                {kf.time.toFixed(2)}s · {kf.easing}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteKeyframeById(kf.id)}
                                className="text-red-400 hover:text-red-300"
                                title="Delete keyframe"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: Saved Projects & Presets */}
            {dockTab === "projects" && (
              <div className="grid max-h-56 gap-3 overflow-y-auto spider-scrollbar md:grid-cols-2">
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-[#8E95A4]">Starter Templates</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PRESET_LIST.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleLoadPreset(p.id)}
                        className="rounded-lg border border-white/10 bg-[#121620] px-3 py-2 text-left text-xs text-white hover:border-white/30"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-[11px] font-medium text-[#8E95A4]">Saved in Browser</p>
                    <button
                      type="button"
                      onClick={handleSaveProject}
                      className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] text-white"
                    >
                      <Save className="h-3 w-3" />
                      Save Current
                    </button>
                  </div>
                  <div className="space-y-1">
                    {savedProjects.length === 0 ? (
                      <p className="rounded-lg border border-white/8 bg-[#121620] p-3 text-xs text-[#6B7280]">
                        No saved scenes yet. Click Save to keep your animation.
                      </p>
                    ) : (
                      savedProjects.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-lg border border-white/10 bg-[#121620] px-2.5 py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setProject(p);
                              setSelectedId(p.objects[0]?.id ?? null);
                              scrubTo(0);
                              setIsPlaying(true);
                              showNotice(`Loaded "${p.name}"`);
                            }}
                            className="flex-1 text-left text-white"
                          >
                            {p.name}{" "}
                            <span className="text-[10px] text-[#6B7280]">
                              ({p.objects.length} obj · {p.duration}s)
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = deleteSavedAnimProject(p.id);
                              setSavedProjects(next);
                            }}
                            className="p-1 text-red-400 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Export JSON convenience row when on objects/inspector/projects */}
            {dockTab === "projects" && (
              <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-white/8 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const filename = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "_") || "spider_anim"}.json`;
                    triggerBlobDownload(
                      new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }),
                      filename
                    );
                    showNotice(`Exported ${filename}`);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-white/12 px-2.5 py-1 text-[11px] text-[#C7CCD6] hover:text-white"
                >
                  <Download className="h-3 w-3" />
                  Export JSON
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
