import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { jetbotAudio } from "../audio/jetbotAudio";
import { CAMERA_PRESETS, JETBOT_PART_MAP } from "../data/jetbotParts";
import { AutopilotPlanner } from "../three/autopilotPlanner";
import { buildArena, type ArenaController } from "../three/buildArena";
import { buildJetBotModel, type JetBotRig } from "../three/buildJetBot";
import { createProceduralTextures } from "../three/proceduralTextures";
import type {
  AppTab,
  ArenaMap,
  ArenaTheme,
  CameraPreset,
  ChassisFinish,
  DriveCameraMode,
  GamePhase,
  JetBotPartId,
  TelemetrySnapshot,
} from "../types/jetbot";

export interface VirtualDriveInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
}

export interface JetBotControllerBridge {
  triggerPulse: () => void;
  resetMission: (stage?: number, nextMap?: ArenaMap) => void;
  focusCameraPreset: (preset: CameraPreset) => void;
  focusDriveCamera: (mode: DriveCameraMode) => void;
  focusPart: (partId: JetBotPartId) => void;
  centerOnRobot: () => void;
  setVirtualDrive: (input: Partial<VirtualDriveInput>) => void;
  setBotHeading: (deg: number) => void;
  setStationPosition: (
    x: number,
    z: number,
    stationIndex?: number,
  ) => { x: number; z: number };
}

interface JetBotCanvasProps {
  tab: AppTab;
  gamePhase: GamePhase;
  stage: number;
  arenaMap: ArenaMap;
  arenaTheme: ArenaTheme;
  driveCameraMode: DriveCameraMode;
  explodeTarget: number;
  chassisFinish: ChassisFinish;
  autoRotate: boolean;
  autopilotActive: boolean;
  placingStation: boolean;
  selectedStationIndex: number;
  selectedPartId: JetBotPartId | null;
  onSelectPart: (partId: JetBotPartId | null) => void;
  onTelemetryUpdate: (snapshot: TelemetrySnapshot) => void;
  onStationPositionChange: (x: number, z: number, index: number) => void;
  onStageChange?: (stage: number) => void;
  onTogglePause: () => void;
  bridgeRef: React.MutableRefObject<JetBotControllerBridge | null>;
}

const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _camPanFwd = new THREE.Vector3();
const _camPanRight = new THREE.Vector3();
const _camPanMove = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _floorHit = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement("canvas");
    const gl = probeCanvas.getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function JetBotCanvas({
  tab,
  gamePhase,
  stage,
  arenaMap,
  arenaTheme,
  driveCameraMode,
  explodeTarget,
  chassisFinish,
  autoRotate,
  autopilotActive,
  placingStation,
  selectedStationIndex,
  selectedPartId,
  onSelectPart,
  onTelemetryUpdate,
  onStationPositionChange,
  onStageChange,
  onTogglePause,
  bridgeRef,
}: JetBotCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const propsRef = useRef({
    tab,
    gamePhase,
    stage,
    arenaMap,
    arenaTheme,
    driveCameraMode,
    explodeTarget,
    chassisFinish,
    autoRotate,
    autopilotActive,
    placingStation,
    selectedStationIndex,
    selectedPartId,
    onSelectPart,
    onTelemetryUpdate,
    onStationPositionChange,
    onStageChange,
    onTogglePause,
  });
  propsRef.current = {
    tab,
    gamePhase,
    stage,
    arenaMap,
    arenaTheme,
    driveCameraMode,
    explodeTarget,
    chassisFinish,
    autoRotate,
    autopilotActive,
    placingStation,
    selectedStationIndex,
    selectedPartId,
    onSelectPart,
    onTelemetryUpdate,
    onStationPositionChange,
    onStageChange,
    onTogglePause,
  };

  const simRef = useRef({
    botX: 0,
    botZ: 0,
    botYaw: Math.PI,
    linearVel: 0,
    angularVel: 0,
    batteryPct: 100,
    hullIntegrity: 100,
    score: 0,
    combo: 0,
    comboTimer: 0,
    currentStage: stage,
    stationsCompleted: 0,
    stationsTotal: 4,
    elapsedSec: 0,
    pulseCooldown: 0,
    impactGraceTimer: 0,
    hitstopTimer: 0,
    shakeIntensity: 0,
    explodeCurrent: 0,
    lidarRays: new Array<number>(72).fill(26),
    lidarMinDist: 26,
    autoReverseTimer: 0,
    autoTurnBias: 1,
    autoLastSteerRad: 0,
    yieldingObstacle: false,
    autoStuckCheckTimer: 0,
    autoLastX: 0,
    autoLastZ: 0,
    lapResetTimer: 0,
    manualHeadingHoldTimer: 0,
    camTransitionActive: false,
    camTransitionPos: new THREE.Vector3(5.4, 4.1, 6.2),
    camTransitionTarget: new THREE.Vector3(0, 1.45, 0),
    virtualDrive: {
      forward: false,
      backward: false,
      left: false,
      right: false,
    },
  });

  const rigRef = useRef<JetBotRig | null>(null);
  const arenaRef = useRef<ArenaController | null>(null);
  const envRefs = useRef<{
    scene: THREE.Scene;
    hemiLight: THREE.HemisphereLight;
    keyLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    headingArrow: THREE.Mesh;
  } | null>(null);

  // Active effective map & theme: Cyber circuit in 3D Model showcase, user-chosen map/theme in Drive mode
  const effectiveMap: ArenaMap = tab === "drive" ? arenaMap : "circuit";
  const effectiveTheme: ArenaTheme = tab === "drive" ? arenaTheme : "cyber";

  // Sync chassis finish
  useEffect(() => {
    rigRef.current?.setChassisFinish(chassisFinish);
  }, [chassisFinish]);

  // Sync selected part highlight
  useEffect(() => {
    rigRef.current?.setHighlightedPart(selectedPartId);
  }, [selectedPartId]);

  // Sync Arena Map & Theme lighting, fog, and obstacles
  useEffect(() => {
    const arena = arenaRef.current;
    const env = envRefs.current;
    if (!arena || !env) return;

    arena.setMap(effectiveMap);
    arena.setTheme(effectiveTheme);

    if (effectiveMap === "track") {
      env.scene.background = new THREE.Color(0xdbeae1);
      env.scene.fog = null;
      env.hemiLight.color.setHex(0xffffff);
      env.hemiLight.groundColor.setHex(0x6ca87d);
      env.hemiLight.intensity = 1.24;
      env.keyLight.color.setHex(0xfffaf0);
      env.keyLight.intensity = 1.98;
      env.keyLight.position.set(42, 85, 30);
      const sd = 148;
      env.keyLight.shadow.camera.left = -sd;
      env.keyLight.shadow.camera.right = sd;
      env.keyLight.shadow.camera.top = sd;
      env.keyLight.shadow.camera.bottom = -sd;
      env.keyLight.shadow.camera.far = 320;
      env.keyLight.shadow.camera.updateProjectionMatrix();
      env.rimLight.intensity = 0.36;
    } else if (effectiveTheme === "gazebo") {
      env.scene.background = new THREE.Color(0xdce8e0);
      env.scene.fog = new THREE.FogExp2(0xdce8e0, 0.0028);
      env.hemiLight.color.setHex(0xffffff);
      env.hemiLight.groundColor.setHex(0x88b498);
      env.hemiLight.intensity = 1.18;
      env.keyLight.color.setHex(0xfffaf0);
      env.keyLight.intensity = 1.95;
      env.keyLight.position.set(22, 42, 26);
      const sd = 48;
      env.keyLight.shadow.camera.left = -sd;
      env.keyLight.shadow.camera.right = sd;
      env.keyLight.shadow.camera.top = sd;
      env.keyLight.shadow.camera.bottom = -sd;
      env.keyLight.shadow.camera.far = 115;
      env.keyLight.shadow.camera.updateProjectionMatrix();
      env.rimLight.intensity = 0.35;
    } else {
      env.scene.background = new THREE.Color(0x160708);
      env.scene.fog = new THREE.FogExp2(0x1b0708, 0.0135);
      env.hemiLight.color.setHex(0x9ec5ff);
      env.hemiLight.groundColor.setHex(0x3a1214);
      env.hemiLight.intensity = 0.72;
      env.keyLight.color.setHex(0xfff1dc);
      env.keyLight.intensity = 1.85;
      env.keyLight.position.set(8, 14, 10);
      const sd = tab === "drive" ? 28 : 14;
      env.keyLight.shadow.camera.left = -sd;
      env.keyLight.shadow.camera.right = sd;
      env.keyLight.shadow.camera.top = sd;
      env.keyLight.shadow.camera.bottom = -sd;
      env.keyLight.shadow.camera.far = 50;
      env.keyLight.shadow.camera.updateProjectionMatrix();
      env.rimLight.intensity = 0.65;
    }
  }, [effectiveMap, effectiveTheme, tab]);

  // Sync camera view when switching between Model and Drive modes or DriveCameraMode
  useEffect(() => {
    const isDrive = tab === "drive";
    arenaRef.current?.setGameObjectsVisible(isDrive);
    rigRef.current?.setSensorOverlaysVisible(isDrive, isDrive);
    if (envRefs.current) {
      envRefs.current.headingArrow.visible = isDrive;
    }

    if (!isDrive) {
      simRef.current.botX = 0;
      simRef.current.botZ = 0;
      simRef.current.botYaw = 0;
      simRef.current.linearVel = 0;
      simRef.current.angularVel = 0;
      if (rigRef.current) {
        rigRef.current.root.position.set(0, 0, 0);
        rigRef.current.root.rotation.set(0, 0, 0);
      }
      jetbotAudio.updateMotorHum(0, false);
      simRef.current.camTransitionPos.set(5.4, 4.1, 6.2);
      simRef.current.camTransitionTarget.set(0, 1.45, 0);
      simRef.current.camTransitionActive = true;
    } else if (driveCameraMode === "free") {
      if (effectiveMap === "track") {
        simRef.current.camTransitionPos.set(36, 128, 224);
        simRef.current.camTransitionTarget.set(0, 0, 8);
      } else {
        simRef.current.camTransitionPos.set(0, 44, 48);
        simRef.current.camTransitionTarget.set(0, 0, 0);
      }
      simRef.current.camTransitionActive = true;
    } else if (driveCameraMode === "top") {
      if (effectiveMap === "track") {
        simRef.current.camTransitionPos.set(0, 260, 18);
        simRef.current.camTransitionTarget.set(0, 0, 0);
      } else {
        simRef.current.camTransitionPos.set(0, 68, 8);
        simRef.current.camTransitionTarget.set(0, 0, 0);
      }
      simRef.current.camTransitionActive = true;
    }
  }, [tab, driveCameraMode, effectiveMap]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);
    renderer.domElement.addEventListener(
      "webglcontextrestored",
      handleContextRestored,
    );

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x160708);
    scene.fog = new THREE.FogExp2(0x1b0708, 0.0135);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 4500);
    camera.position.set(5.4, 4.1, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.enablePan = true;
    controls.screenSpacePanning = false; // Pan smoothly parallel to arena floor
    controls.panSpeed = 2.0;
    controls.zoomSpeed = 1.65;
    controls.rotateSpeed = 1.05;
    controls.minDistance = 1.0;
    controls.maxDistance = Infinity;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI * 0.496;
    controls.target.set(0, 1.45, 0);

    controls.addEventListener("start", () => {
      simRef.current.camTransitionActive = false;
    });

    const hemiLight = new THREE.HemisphereLight(0x9ec5ff, 0x3a1214, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    keyLight.position.set(8, 14, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 55;
    const d = 14;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x34d399, 0.65);
    rimLight.position.set(-9, 7, -10);
    scene.add(rimLight);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAnisotropy);
    const arena = buildArena(textures);
    const planner = new AutopilotPlanner();
    arenaRef.current = arena;
    scene.add(arena.root);

    const jetbot = buildJetBotModel(textures, isSoftwareGl);
    rigRef.current = jetbot;
    jetbot.setChassisFinish(propsRef.current.chassisFinish);
    scene.add(jetbot.root);

    // Clear Ground Heading Chevron in front of JetBot (makes overhead/free driving effortless)
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.85);
    arrowShape.lineTo(0.65, -0.35);
    arrowShape.lineTo(0, -0.05);
    arrowShape.lineTo(-0.65, -0.35);
    arrowShape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(arrowShape);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const headingArrow = new THREE.Mesh(arrowGeo, arrowMat);
    headingArrow.position.set(0, 0.04, 3.25);
    headingArrow.visible = false;
    jetbot.root.add(headingArrow);

    envRefs.current = {
      scene,
      hemiLight,
      keyLight,
      rimLight,
      headingArrow,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    simRef.current.stationsTotal = arena.loadStage(propsRef.current.stage);
    arena.setGameObjectsVisible(propsRef.current.tab === "drive");

    bridgeRef.current = {
      triggerPulse: () => {
        if (
          propsRef.current.tab === "drive" &&
          propsRef.current.gamePhase === "playing" &&
          simRef.current.pulseCooldown <= 0
        ) {
          simRef.current.pulseCooldown = 3.0;
          arena.triggerLidarPulse(simRef.current.botX, simRef.current.botZ);
          jetbotAudio.playLidarPing();
        }
      },
      resetMission: (nextStage?: number, nextMap?: ArenaMap) => {
        const s = simRef.current;
        const stg = nextStage ?? propsRef.current.stage;
        const mapToLoad = nextMap ?? propsRef.current.arenaMap;
        const isTrack = mapToLoad === "track";
        arena.setMap(mapToLoad);
        arena.setTheme(propsRef.current.arenaTheme);
        s.currentStage = stg;
        s.botX = 0;
        s.botZ = isTrack ? arena.startPosZ : 0;
        s.botYaw = Math.PI;
        s.linearVel = 0;
        s.angularVel = 0;
        s.batteryPct = 100;
        s.hullIntegrity = 100;
        if (stg === 1) s.score = 0;
        s.combo = 0;
        s.comboTimer = 0;
        s.stationsCompleted = 0;
        s.elapsedSec = 0;
        s.pulseCooldown = 0;
        s.impactGraceTimer = 0;
        s.hitstopTimer = 0;
        s.shakeIntensity = 0;
        s.autoReverseTimer = 0;
        s.autoTurnBias = 1;
        s.autoLastSteerRad = 0;
        s.autoStuckCheckTimer = 0;
        s.autoLastX = s.botX;
        s.autoLastZ = s.botZ;
        s.lapResetTimer = 0;
        s.manualHeadingHoldTimer = 0;
        planner.reset();
        s.stationsTotal = arena.loadStage(stg);
        jetbot.root.position.set(s.botX, 0, s.botZ);
        jetbot.root.rotation.set(0, s.botYaw, 0);

        if (propsRef.current.driveCameraMode === "free") {
          if (isTrack) {
            s.camTransitionPos.set(36, 128, 224);
            s.camTransitionTarget.set(0, 0, 8);
          } else {
            s.camTransitionPos.set(0, 44, 48);
            s.camTransitionTarget.set(0, 0, 0);
          }
          s.camTransitionActive = true;
        } else if (propsRef.current.driveCameraMode === "top") {
          if (isTrack) {
            s.camTransitionPos.set(0, 260, 18);
            s.camTransitionTarget.set(0, 0, 0);
          } else {
            s.camTransitionPos.set(0, 68, 8);
            s.camTransitionTarget.set(0, 0, 0);
          }
          s.camTransitionActive = true;
        } else {
          camera.position.set(
            s.botX - Math.sin(s.botYaw) * 9.5,
            6.2,
            s.botZ - Math.cos(s.botYaw) * 9.5,
          );
          controls.target.set(
            s.botX + Math.sin(s.botYaw) * 2.0,
            1.4,
            s.botZ + Math.cos(s.botYaw) * 2.0,
          );
          controls.update();
        }
      },
      focusCameraPreset: (preset: CameraPreset) => {
        const cfg = CAMERA_PRESETS[preset];
        simRef.current.camTransitionPos.set(...cfg.position);
        simRef.current.camTransitionTarget.set(...cfg.target);
        simRef.current.camTransitionActive = true;
      },
      focusDriveCamera: (mode: DriveCameraMode) => {
        const s = simRef.current;
        const isTrack = propsRef.current.arenaMap === "track";
        if (mode === "free") {
          if (isTrack) {
            s.camTransitionPos.set(36, 128, 224);
            s.camTransitionTarget.set(0, 0, 8);
          } else {
            s.camTransitionPos.set(0, 44, 48);
            s.camTransitionTarget.set(0, 0, 0);
          }
          s.camTransitionActive = true;
        } else if (mode === "top") {
          if (isTrack) {
            s.camTransitionPos.set(0, 260, 18);
            s.camTransitionTarget.set(0, 0, 0);
          } else {
            s.camTransitionPos.set(0, 68, 8);
            s.camTransitionTarget.set(0, 0, 0);
          }
          s.camTransitionActive = true;
        }
      },
      focusPart: (partId: JetBotPartId) => {
        const info = JETBOT_PART_MAP[partId];
        if (!info) return;
        const explodeY = info.explodeOffsetY * simRef.current.explodeCurrent;
        simRef.current.camTransitionTarget.set(
          info.focusTarget[0],
          info.focusTarget[1] + explodeY,
          info.focusTarget[2],
        );
        simRef.current.camTransitionPos.set(
          info.focusCameraOffset[0],
          info.focusCameraOffset[1] + explodeY,
          info.focusCameraOffset[2],
        );
        simRef.current.camTransitionActive = true;
      },
      centerOnRobot: () => {
        const s = simRef.current;
        const isTrack = propsRef.current.arenaMap === "track";
        s.camTransitionTarget.set(s.botX, 1.1, s.botZ);
        s.camTransitionPos.set(
          s.botX - Math.sin(s.botYaw) * (isTrack ? 22 : 13),
          isTrack ? 16 : 12.5,
          s.botZ - Math.cos(s.botYaw) * (isTrack ? 22 : 13),
        );
        s.camTransitionActive = true;
      },
      setVirtualDrive: (input: Partial<VirtualDriveInput>) => {
        Object.assign(simRef.current.virtualDrive, input);
      },
      setBotHeading: (deg: number) => {
        const s = simRef.current;
        const normDeg = ((deg % 360) + 360) % 360;
        // 0° = screen Up (-Z, botYaw = PI), 90° = Right (+X, botYaw = PI/2), 180° = Down (+Z, botYaw = 0)
        s.botYaw = ((180 - normDeg) * Math.PI) / 180;
        s.angularVel = 0;
        s.manualHeadingHoldTimer = 1.25;
        jetbot.root.rotation.y = s.botYaw;
      },
      setStationPosition: (x: number, z: number, stationIndex = 0) => {
        const clamped = arena.setStationPosition(x, z, stationIndex);
        planner.reset();
        simRef.current.stationsCompleted = arena.stations.filter(
          (st) => st.completed,
        ).length;
        simRef.current.lapResetTimer = 0;
        return clamped;
      },
    };

    const heldKeys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if (e.code === "Space") {
        if (!heldKeys.has("Space")) {
          if (
            propsRef.current.tab === "drive" &&
            propsRef.current.gamePhase === "playing" &&
            simRef.current.pulseCooldown <= 0
          ) {
            simRef.current.pulseCooldown = 3.0;
            arena.triggerLidarPulse(simRef.current.botX, simRef.current.botZ);
            jetbotAudio.playLidarPing();
          }
        }
        if (propsRef.current.tab === "drive") {
          e.preventDefault();
        }
      }

      if (e.code === "KeyC" && !heldKeys.has("KeyC")) {
        if (propsRef.current.tab === "drive") {
          bridgeRef.current?.centerOnRobot();
        }
      }

      if (e.code === "Escape" && !heldKeys.has("Escape")) {
        if (propsRef.current.tab === "drive") {
          propsRef.current.onTogglePause();
        }
      }

      heldKeys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      heldKeys.delete(e.code);
    };

    const onWindowBlur = () => {
      heldKeys.clear();
      simRef.current.virtualDrive.forward = false;
      simRef.current.virtualDrive.backward = false;
      simRef.current.virtualDrive.left = false;
      simRef.current.virtualDrive.right = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);

    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverTime = 0;
    _raycaster.layers.set(1);

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (propsRef.current.tab === "drive") {
        renderer.domElement.style.cursor = propsRef.current.placingStation
          ? "crosshair"
          : "grab";
        return;
      }
      const now = performance.now();
      if (now - lastHoverTime < 45) return;
      lastHoverTime = now;

      updatePointerNdc(e.clientX, e.clientY);
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(jetbot.interactiveMeshes, false);
      renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "grab";
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 6) return;

      if (propsRef.current.tab === "drive") {
        if (propsRef.current.placingStation) {
          updatePointerNdc(e.clientX, e.clientY);
          _raycaster.setFromCamera(_pointerNdc, camera);
          if (_raycaster.ray.intersectPlane(_floorPlane, _floorHit)) {
            const idx = propsRef.current.selectedStationIndex;
            const placed = arena.setStationPosition(
              _floorHit.x,
              _floorHit.z,
              idx,
            );
            planner.reset();
            simRef.current.stationsCompleted = arena.stations.filter(
              (st) => st.completed,
            ).length;
            simRef.current.lapResetTimer = 0;
            jetbotAudio.playUiClick();
            propsRef.current.onStationPositionChange(
              Math.round(placed.x),
              Math.round(placed.z),
              idx,
            );
          }
        }
        return;
      }

      updatePointerNdc(e.clientX, e.clientY);
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(jetbot.interactiveMeshes, false);
      if (hits.length > 0) {
        const partId = hits[0].object.userData.partId as JetBotPartId | undefined;
        if (partId) {
          jetbotAudio.playUiClick();
          propsRef.current.onSelectPart(partId);
        }
      } else {
        propsRef.current.onSelectPart(null);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsedTotal = 0;
    let lastTelemetryPush = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      elapsedTotal += dt;

      const props = propsRef.current;
      const s = simRef.current;

      jetbot.lidarTurret.rotation.y += dt * 7.5;

      const targetExplode = props.tab === "drive" ? 0 : props.explodeTarget;
      s.explodeCurrent = THREE.MathUtils.damp(
        s.explodeCurrent,
        targetExplode,
        8.5,
        dt,
      );
      jetbot.setExplodeFactor(s.explodeCurrent);

      if (props.tab !== "drive") {
        if (props.autoRotate || props.gamePhase === "title") {
          jetbot.root.rotation.y += dt * 0.34;
        }

        if (s.camTransitionActive) {
          const dampK = 1 - Math.exp(-6.5 * dt);
          camera.position.lerp(s.camTransitionPos, dampK);
          controls.target.lerp(s.camTransitionTarget, dampK);
          if (
            camera.position.distanceTo(s.camTransitionPos) < 0.04 &&
            controls.target.distanceTo(s.camTransitionTarget) < 0.04
          ) {
            s.camTransitionActive = false;
          }
        }

        controls.enabled = true;
        controls.update();

        if (Math.abs(camera.fov - 50) > 0.1) {
          camera.fov = THREE.MathUtils.damp(camera.fov, 50, 6, dt);
          camera.updateProjectionMatrix();
        }
      } else {
        // DRIVE & LIDAR GAME MODE
        if (props.gamePhase === "playing") {
          if (s.hitstopTimer > 0) {
            s.hitstopTimer = Math.max(0, s.hitstopTimer - dt);
          } else {
            s.elapsedSec += dt;
            if (s.pulseCooldown > 0) {
              s.pulseCooldown = Math.max(0, s.pulseCooldown - dt);
            }
            if (s.impactGraceTimer > 0) {
              s.impactGraceTimer = Math.max(0, s.impactGraceTimer - dt);
            }
            if (s.comboTimer > 0) {
              s.comboTimer = Math.max(0, s.comboTimer - dt);
              if (s.comboTimer === 0) s.combo = 0;
            }

            s.lidarMinDist = arena.computeLidarScan(
              s.botX,
              s.botZ,
              s.botYaw,
              s.lidarRays,
            );

            let throttleInput = 0;
            let steerInput = 0;

            if (heldKeys.has("KeyW") || heldKeys.has("ArrowUp") || s.virtualDrive.forward) {
              throttleInput += 1;
            }
            if (heldKeys.has("KeyS") || heldKeys.has("ArrowDown") || s.virtualDrive.backward) {
              throttleInput -= 0.78;
            }
            if (heldKeys.has("KeyA") || heldKeys.has("ArrowLeft") || s.virtualDrive.left) {
              steerInput += 1;
            }
            if (heldKeys.has("KeyD") || heldKeys.has("ArrowRight") || s.virtualDrive.right) {
              steerInput -= 1;
            }

            if (s.manualHeadingHoldTimer > 0) {
              s.manualHeadingHoldTimer = Math.max(
                0,
                s.manualHeadingHoldTimer - dt,
              );
            }

            let autopilotMinMargin = Infinity;
            let yieldingObstacle = false;
            const usingAutopilot =
              props.autopilotActive &&
              throttleInput === 0 &&
              steerInput === 0;

            if (usingAutopilot) {
              let hasGoal = false;
              let goalX = 0;
              let goalZ = 0;
              let isStationGoal = false;

              if (props.arenaMap === "track") {
                hasGoal = true;
                goalX = 0;
                goalZ = arena.finishLineZ - 4;
              } else {
                let nearestStation = null;
                let nearestDistSq = Infinity;
                for (let i = 0; i < arena.stations.length; i++) {
                  const st = arena.stations[i];
                  if (st.completed) continue;
                  const d2 = (st.x - s.botX) ** 2 + (st.z - s.botZ) ** 2;
                  if (d2 < nearestDistSq) {
                    nearestDistSq = d2;
                    nearestStation = st;
                  }
                }
                if (nearestStation) {
                  hasGoal = true;
                  goalX = nearestStation.x;
                  goalZ = nearestStation.z;
                  isStationGoal = true;
                }
              }

              if (hasGoal) {
                const plan = planner.step({
                  arenaMap: props.arenaMap,
                  arenaTheme: props.arenaTheme,
                  arenaRadius: arena.arenaRadius,
                  gazeboHalfSize: arena.gazeboHalfSize,
                  trackHalfW: arena.trackHalfW,
                  trackLengthHalf: arena.trackLengthHalf,
                  botX: s.botX,
                  botZ: s.botZ,
                  botYaw: s.botYaw,
                  linearVel: s.linearVel,
                  angularVel: s.angularVel,
                  goalX,
                  goalZ,
                  isStationGoal,
                  obstacles: arena.obstacles,
                  patrols: arena.patrols,
                  prevSteer: s.autoLastSteerRad,
                  dt,
                });
                throttleInput = plan.throttle;
                steerInput = plan.steer;
                s.autoLastSteerRad = plan.steer;
                autopilotMinMargin = plan.minImmediateMargin;
                yieldingObstacle = plan.yieldingToMovingObstacle;
              } else {
                // Hold gently during brief lap-celebration pause before station reset
                throttleInput = 0;
                steerInput = 0;
              }
            }
            s.yieldingObstacle = yieldingObstacle;

            // Half speed (6.4 m/s) for smooth, controllable inspection
            const maxSpeed = 6.4;
            const maxTurn = 2.2;
            const targetVel = throttleInput * maxSpeed;
            const targetAng = steerInput * maxTurn;

            s.linearVel = THREE.MathUtils.damp(
              s.linearVel,
              targetVel,
              yieldingObstacle ? 16.0 : 8.5,
              dt,
            );
            s.angularVel = THREE.MathUtils.damp(
              s.angularVel,
              targetAng,
              10.5,
              dt,
            );

            // Active pre-collision safety guard in autopilot so momentum never carries into obstacles
            if (usingAutopilot) {
              if (yieldingObstacle && Math.abs(s.linearVel) < 0.2) {
                s.linearVel = 0;
              } else if (autopilotMinMargin < 0.28 && s.linearVel > 0) {
                s.linearVel = 0;
              } else if (autopilotMinMargin < 0.55 && s.linearVel > 1.5) {
                s.linearVel = 1.5;
              }
            }

            s.botYaw += s.angularVel * dt;
            const nextX = s.botX + Math.sin(s.botYaw) * s.linearVel * dt;
            const nextZ = s.botZ + Math.cos(s.botYaw) * s.linearVel * dt;

            const leftWheelSpeed = s.linearVel - s.angularVel * 2.1;
            const rightWheelSpeed = s.linearVel + s.angularVel * 2.1;
            jetbot.leftWheel.rotation.x += (leftWheelSpeed * dt) / 0.8;
            jetbot.rightWheel.rotation.x += (rightWheelSpeed * dt) / 0.8;
            jetbot.casterFront.rotation.x += (s.linearVel * dt) / 0.27;
            jetbot.casterBack.rotation.x += (s.linearVel * dt) / 0.27;

            jetbot.root.rotation.x = THREE.MathUtils.damp(
              jetbot.root.rotation.x,
              -throttleInput * 0.032,
              10,
              dt,
            );

            // Smooth wall-sliding collision resolution
            const botRadius = 2.35;
            let heavyImpact = false;
            let resolvedX = nextX;
            let resolvedZ = nextZ;

            for (const box of arena.obstacles) {
              const closestX = THREE.MathUtils.clamp(
                resolvedX,
                box.x - box.halfW,
                box.x + box.halfW,
              );
              const closestZ = THREE.MathUtils.clamp(
                resolvedZ,
                box.z - box.halfD,
                box.z + box.halfD,
              );
              const dx = resolvedX - closestX;
              const dz = resolvedZ - closestZ;
              const distSq = dx * dx + dz * dz;
              if (distSq < botRadius * botRadius) {
                const dist = Math.sqrt(distSq) || 0.001;
                const nx = dx / dist;
                const nz = dz / dist;
                const push = botRadius - dist;
                resolvedX += nx * push;
                resolvedZ += nz * push;

                // Only trigger heavy impact on direct fast head-on crashes
                const dirX = Math.sin(s.botYaw);
                const dirZ = Math.cos(s.botYaw);
                const approachDot = Math.abs(dirX * nx + dirZ * nz);
                if (
                  Math.abs(s.linearVel) > 6.5 &&
                  approachDot > 0.65 &&
                  s.impactGraceTimer <= 0
                ) {
                  heavyImpact = true;
                }
              }
            }

            // Patrol drone collisions
            for (const p of arena.patrols) {
              const dx = resolvedX - p.x;
              const dz = resolvedZ - p.z;
              const minD = botRadius + p.radius;
              const distSq = dx * dx + dz * dz;
              if (distSq < minD * minD) {
                const dist = Math.sqrt(distSq) || 0.001;
                const push = minD - dist + 0.25;
                resolvedX += (dx / dist) * push;
                resolvedZ += (dz / dist) * push;
                if (p.stunTimer <= 0) {
                  heavyImpact = true;
                  s.hullIntegrity = Math.max(0, s.hullIntegrity - 14);
                  p.stunTimer = 1.2;
                }
              }
            }

            // Perimeter boundary clamp (Corridor in Track, Square in Gazebo, Circle in Cyber)
            if (props.arenaMap === "track") {
              const boundX = arena.trackHalfW - botRadius;
              const boundZ = arena.trackLengthHalf - botRadius;
              if (resolvedX > boundX) {
                resolvedX = boundX;
              } else if (resolvedX < -boundX) {
                resolvedX = -boundX;
              }
              if (resolvedZ > boundZ) {
                resolvedZ = boundZ;
              } else if (resolvedZ < -boundZ) {
                resolvedZ = -boundZ;
              }
            } else if (props.arenaTheme === "gazebo") {
              const bound = arena.gazeboHalfSize - botRadius;
              if (resolvedX > bound) {
                resolvedX = bound;
              } else if (resolvedX < -bound) {
                resolvedX = -bound;
              }
              if (resolvedZ > bound) {
                resolvedZ = bound;
              } else if (resolvedZ < -bound) {
                resolvedZ = -bound;
              }
            } else {
              const radialDist = Math.hypot(resolvedX, resolvedZ);
              const maxR = arena.arenaRadius - botRadius;
              if (radialDist > maxR) {
                resolvedX = (resolvedX / radialDist) * maxR;
                resolvedZ = (resolvedZ / radialDist) * maxR;
              }
            }

            if (heavyImpact) {
              s.linearVel *= -0.25;
              s.impactGraceTimer = 0.75;
              s.hitstopTimer = 0.04;
              s.shakeIntensity = 0.26;
              s.hullIntegrity = Math.max(0, s.hullIntegrity - 6);
              s.combo = 0;
              arena.spawnBurst(resolvedX, 1.1, resolvedZ, 0xf43f5e);
              jetbotAudio.playCollisionImpact(0.8);
            }

            s.botX = resolvedX;
            s.botZ = resolvedZ;
            jetbot.root.position.set(s.botX, 0, s.botZ);
            jetbot.root.rotation.y = s.botYaw;

            if (props.arenaMap === "track") {
              // Crossing the Finish Line advances to the next Stage (Màn)
              if (s.botZ <= arena.finishLineZ) {
                const clearedStage = s.currentStage;
                s.score += 500 * clearedStage;
                s.batteryPct = 100;
                s.hullIntegrity = 100;
                arena.spawnBurst(s.botX, 2.5, arena.finishLineZ, 0x10b981);
                jetbotAudio.playStageClear();

                const nextStage = clearedStage + 1;
                s.currentStage = nextStage;
                props.onStageChange?.(nextStage);
                s.stationsTotal = arena.loadStage(nextStage);
                planner.reset();
                s.botX = 0;
                s.botZ = arena.startPosZ;
                s.botYaw = Math.PI;
                s.linearVel = 0;
                s.angularVel = 0;
                s.autoReverseTimer = 0;
                s.autoLastSteerRad = 0;
                s.autoLastX = 0;
                s.autoLastZ = arena.startPosZ;
                jetbot.root.position.set(s.botX, 0, s.botZ);
                jetbot.root.rotation.set(0, s.botYaw, 0);

                if (props.driveCameraMode === "free") {
                  // Leave user's free camera untouched when advancing stages
                }
              }
            } else {
              for (const st of arena.stations) {
                if (st.completed) continue;
                const d2 = (st.x - s.botX) ** 2 + (st.z - s.botZ) ** 2;
                if (d2 < 4.5 * 4.5) {
                  arena.markStationCompleted(st);
                  s.stationsCompleted += 1;
                  s.combo += 1;
                  s.comboTimer = 8.5;
                  s.score += 250 * s.combo;
                  s.batteryPct = 100;
                  arena.spawnBurst(st.x, 2.2, st.z, 0x10b981);
                  jetbotAudio.playBeaconCollect(s.combo);

                  if (
                    s.stationsCompleted >= arena.stations.length &&
                    arena.stations.length > 0
                  ) {
                    jetbotAudio.playStageClear();
                    s.lapResetTimer = 1.6;
                  }
                }
              }

              if (s.lapResetTimer > 0) {
                s.lapResetTimer = Math.max(0, s.lapResetTimer - dt);
                if (s.lapResetTimer === 0) {
                  arena.resetAllStations();
                  s.stationsCompleted = 0;
                  s.combo = 0;
                }
              }
            }

            jetbotAudio.updateMotorHum(s.linearVel / maxSpeed, true);
            arena.updateArena(dt, elapsedTotal);
          }
        } else {
          jetbotAudio.updateMotorHum(0, false);
          arena.updateArena(dt * 0.25, elapsedTotal);
        }

        // Camera handling inside Drive mode:
        // "free" or "top" -> FULL unrestricted OrbitControls + IJKL/UO keyboard pan & zoom!
        // "chase" -> Smooth follow camera behind JetBot
        if (props.driveCameraMode === "chase") {
          const chaseDist = 8.8 + Math.abs(s.linearVel) * 0.12;
          const chaseHeight = 5.8;
          _camGoalPos.set(
            s.botX - Math.sin(s.botYaw) * chaseDist,
            chaseHeight,
            s.botZ - Math.cos(s.botYaw) * chaseDist,
          );
          _camGoalTarget.set(
            s.botX + Math.sin(s.botYaw) * 2.4,
            1.25,
            s.botZ + Math.cos(s.botYaw) * 2.4,
          );

          if (s.shakeIntensity > 0.005) {
            _camGoalPos.x += (Math.random() - 0.5) * s.shakeIntensity;
            _camGoalPos.y += (Math.random() - 0.5) * s.shakeIntensity * 0.7;
            s.shakeIntensity *= Math.exp(-12 * dt);
          }

          const camFollowK = 1 - Math.exp(-6.2 * dt);
          camera.position.lerp(_camGoalPos, camFollowK);
          controls.target.lerp(_camGoalTarget, camFollowK);
          controls.enabled = false;
          camera.lookAt(controls.target);

          const targetFov = 50 + (Math.abs(s.linearVel) / 6.4) * 5;
          if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
            camera.updateProjectionMatrix();
          }
        } else {
          // Keyboard free-camera panning (I/K/J/L) & vertical elevation (U/O)
          const camDist = camera.position.distanceTo(controls.target);
          const panRate = Math.max(24, camDist * 0.65) * dt;
          let panFwd = 0;
          let panRight = 0;
          let liftY = 0;
          if (heldKeys.has("KeyI")) panFwd += 1;
          if (heldKeys.has("KeyK")) panFwd -= 1;
          if (heldKeys.has("KeyL")) panRight += 1;
          if (heldKeys.has("KeyJ")) panRight -= 1;
          if (heldKeys.has("KeyU")) liftY += 1;
          if (heldKeys.has("KeyO")) liftY -= 1;

          if (panFwd !== 0 || panRight !== 0 || liftY !== 0) {
            s.camTransitionActive = false;
            camera.getWorldDirection(_camPanFwd);
            _camPanFwd.y = 0;
            if (_camPanFwd.lengthSq() < 1e-6) {
              _camPanFwd.set(0, 0, -1);
            } else {
              _camPanFwd.normalize();
            }
            _camPanRight.set(-_camPanFwd.z, 0, _camPanFwd.x);
            _camPanMove
              .set(0, 0, 0)
              .addScaledVector(_camPanFwd, panFwd * panRate)
              .addScaledVector(_camPanRight, panRight * panRate);
            camera.position.add(_camPanMove);
            controls.target.add(_camPanMove);
            if (liftY !== 0) {
              camera.position.y = Math.max(
                1.5,
                camera.position.y + liftY * panRate * 0.85,
              );
            }
          }

          // FREE OR TOP-DOWN ORBIT MODE
          if (s.camTransitionActive) {
            const dampK = 1 - Math.exp(-6.5 * dt);
            camera.position.lerp(s.camTransitionPos, dampK);
            controls.target.lerp(s.camTransitionTarget, dampK);
            if (
              camera.position.distanceTo(s.camTransitionPos) < 0.08 &&
              controls.target.distanceTo(s.camTransitionTarget) < 0.08
            ) {
              s.camTransitionActive = false;
            }
          }
          controls.enabled = true;
          controls.update();

          if (Math.abs(camera.fov - 50) > 0.1) {
            camera.fov = THREE.MathUtils.damp(camera.fov, 50, 6, dt);
            camera.updateProjectionMatrix();
          }
        }
      }

      if (now - lastTelemetryPush > 66) {
        lastTelemetryPush = now;
        const normYawDeg =
          (((180 - (s.botYaw * 180) / Math.PI) % 360) + 360) % 360;
        const leftVel = s.linearVel - s.angularVel * 2.1;
        const rightVel = s.linearVel + s.angularVel * 2.1;
        props.onTelemetryUpdate({
          speed: Math.abs(s.linearVel),
          leftWheelRpm: Math.round((leftVel / (2 * Math.PI * 0.8)) * 60),
          rightWheelRpm: Math.round((rightVel / (2 * Math.PI * 0.8)) * 60),
          headingDeg: normYawDeg,
          batteryPct: s.batteryPct,
          hullIntegrity: s.hullIntegrity,
          lidarMinDist: s.lidarMinDist,
          lidarRays: s.lidarRays.slice(),
          score: s.score,
          combo: s.combo,
          stage: s.currentStage,
          stationsCompleted: s.stationsCompleted,
          stationsTotal: s.stationsTotal,
          elapsedSec: s.elapsedSec,
          autopilotActive: props.autopilotActive,
          yieldingObstacle: props.autopilotActive && s.yieldingObstacle,
          pulseCooldownPct: Math.max(0, Math.min(1, 1 - s.pulseCooldown / 3.0)),
          posX: s.botX,
          posZ: s.botZ,
          stationCoords: arena.stations.map((st) => ({
            x: Math.round(st.x),
            z: Math.round(st.z),
          })),
        });
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      jetbotAudio.updateMotorHum(0, false);

      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("resize", onResize);

      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener(
        "webglcontextlost",
        handleContextLost,
      );
      renderer.domElement.removeEventListener(
        "webglcontextrestored",
        handleContextRestored,
      );

      arrowGeo.dispose();
      arrowMat.dispose();
      controls.dispose();
      jetbot.dispose();
      arena.dispose();
      textures.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rigRef.current = null;
      arenaRef.current = null;
      envRefs.current = null;
      bridgeRef.current = null;
    };
  }, [bridgeRef]);

  if (contextLost) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#120607] text-slate-200 p-6 text-center">
        <p className="font-display text-xl font-semibold text-emerald-400">
          Ngữ cảnh WebGL tạm thời bị gián đoạn
        </p>
        <p className="mt-2 text-sm text-slate-400 max-w-md">
          Trình duyệt đang khôi phục bộ tăng tốc đồ họa 3D. Vui lòng đợi giây lát
          hoặc tải lại trang nếu cần.
        </p>
      </div>
    );
  }

  return <div ref={mountRef} className="absolute inset-0 w-full h-full" />;
}
