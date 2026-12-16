import * as THREE from "three";
import type { ArenaMap, ArenaTheme } from "../types/jetbot";
import type { ProceduralTextureSet } from "./proceduralTextures";

export interface ObstacleBox {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
}

export type ObstacleKind = "barrier" | "container" | "pillar";

export interface PatrolDrone {
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  axis: "x" | "z";
  originX: number;
  originZ: number;
  range: number;
  speed: number;
  phase: number;
  x: number;
  z: number;
  radius: number;
  stunTimer: number;
}

export interface CompletionStation {
  group: THREE.Group;
  beacon: THREE.Mesh;
  collar: THREE.Mesh;
  padRing: THREE.Mesh;
  obstacle: ObstacleBox;
  x: number;
  z: number;
  completed: boolean;
  index: number;
}

interface BurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

export interface ArenaController {
  root: THREE.Group;
  arenaRadius: number;
  gazeboHalfSize: number;
  trackHalfW: number;
  trackLengthHalf: number;
  startPosZ: number;
  finishLineZ: number;
  obstacles: ObstacleBox[];
  patrols: PatrolDrone[];
  stations: CompletionStation[];
  setTheme: (theme: ArenaTheme) => void;
  setMap: (map: ArenaMap) => void;
  loadStage: (stage: number) => number;
  setGameObjectsVisible: (visible: boolean) => void;
  updateArena: (dt: number, elapsed: number) => void;
  markStationCompleted: (station: CompletionStation) => void;
  resetStation: (station: CompletionStation) => void;
  resetAllStations: () => void;
  setStationPosition: (
    x: number,
    z: number,
    stationIndex?: number,
  ) => { x: number; z: number };
  computeLidarScan: (
    botX: number,
    botZ: number,
    botYaw: number,
    rayDistancesOut: number[],
  ) => number;
  triggerLidarPulse: (botX: number, botZ: number) => void;
  spawnBurst: (x: number, y: number, z: number, hexColor: number) => void;
  dispose: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function rayIntersectAABB(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  box: ObstacleBox,
  maxDist: number,
): number {
  const minX = box.x - box.halfW;
  const maxX = box.x + box.halfW;
  const minZ = box.z - box.halfD;
  const maxZ = box.z + box.halfD;

  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-6) {
    if (ox < minX || ox > maxX) return maxDist;
  } else {
    const invD = 1 / dx;
    let t1 = (minX - ox) * invD;
    let t2 = (maxX - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return maxDist;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < minZ || oz > maxZ) return maxDist;
  } else {
    const invD = 1 / dz;
    let t1 = (minZ - oz) * invD;
    let t2 = (maxZ - oz) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return maxDist;
  }

  return tmin > 0.15 ? tmin : maxDist;
}

function rayIntersectCircle(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  cx: number,
  cz: number,
  r: number,
  maxDist: number,
): number {
  const fx = ox - cx;
  const fz = oz - cz;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return maxDist;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) * 0.5;
  if (t1 > 0.15 && t1 < maxDist) return t1;
  return maxDist;
}

function buildTrackRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  innerOffset: number,
  outerOffset: number,
  yLevel: number,
  uvRepeatScale: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sampled: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i % segments) / segments;
    sampled.push(curve.getPointAt(t));
  }

  let accDist = 0;
  for (let i = 0; i <= segments; i++) {
    if (i > 0) {
      accDist += sampled[i].distanceTo(sampled[i - 1]);
    }
    const t = (i % segments) / segments;
    const tan = curve.getTangentAt(t);
    const len = Math.hypot(tan.x, tan.z) || 1;
    const tx = tan.x / len;
    const tz = tan.z / len;
    const nx = -tz;
    const nz = tx;

    const p = sampled[i];
    positions.push(
      p.x + nx * innerOffset,
      yLevel,
      p.z + nz * innerOffset,
      p.x + nx * outerOffset,
      yLevel,
      p.z + nz * outerOffset,
    );
    normals.push(0, 1, 0, 0, 1, 0);
    const u = accDist / uvRepeatScale;
    uvs.push(u, 0, u, 1);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function buildArena(textures: ProceduralTextureSet): ArenaController {
  const root = new THREE.Group();
  const arenaRadius = 46;
  const gazeboHalfSize = 42;
  const trackHalfW = 56;
  const trackLengthHalf = 136;
  const startPosZ = 122;
  const finishLineZ = -124;
  let currentTheme: ArenaTheme = "cyber";
  let currentMap: ArenaMap = "circuit";
  let currentStage = 1;
  const circuitStationPositions: Array<{ x: number; z: number }> = [
    { x: 0, z: -21 },
    { x: 23, z: 0 },
    { x: 0, z: 21 },
    { x: -23, z: 0 },
  ];

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // ============================================================================
  // 1. CYBER NEON ARENA ENVIRONMENT GROUP
  // ============================================================================
  const cyberEnvGroup = new THREE.Group();
  root.add(cyberEnvGroup);

  const skyGeo = trackGeo(new THREE.SphereGeometry(165, 32, 20));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {},
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 zenith = vec3(0.055, 0.025, 0.03);
          vec3 horizon = vec3(0.28, 0.055, 0.055);
          vec3 nadir = vec3(0.06, 0.02, 0.025);
          float glow = exp(-abs(h - 0.02) * 9.5);
          vec3 col = mix(nadir, zenith, smoothstep(-0.15, 0.45, h));
          col = mix(col, horizon, glow * 0.92);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  cyberEnvGroup.add(new THREE.Mesh(skyGeo, skyMat));

  const cyberFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.arenaFloorColor,
      roughness: 0.72,
      metalness: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  );
  const cyberFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(260, 260)),
    cyberFloorMat,
  );
  cyberFloor.rotation.x = -Math.PI / 2;
  cyberFloor.receiveShadow = true;
  cyberEnvGroup.add(cyberFloor);

  const centerRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const centerRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(3.35, 3.46, 64)),
    centerRingMat,
  );
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.012;
  cyberEnvGroup.add(centerRing);

  const pylonCount = 28;
  const pylonGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.58, 3.2, 6));
  const pylonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      roughness: 0.38,
      metalness: 0.72,
    }),
  );
  const pylonInstanced = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonCount);
  const pylonCapGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 0.18, 6));
  const pylonCapMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x10b981 }));
  const pylonCapInstanced = new THREE.InstancedMesh(
    pylonCapGeo,
    pylonCapMat,
    pylonCount,
  );
  for (let i = 0; i < pylonCount; i++) {
    const angle = (i / pylonCount) * Math.PI * 2;
    const px = Math.cos(angle) * (arenaRadius + 1.2);
    const pz = Math.sin(angle) * (arenaRadius + 1.2);
    _dummy.position.set(px, 1.6, pz);
    _dummy.rotation.set(0, -angle, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    pylonInstanced.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(px, 3.25, pz);
    _dummy.updateMatrix();
    pylonCapInstanced.setMatrixAt(i, _dummy.matrix);
  }
  pylonInstanced.instanceMatrix.needsUpdate = true;
  pylonInstanced.computeBoundingSphere();
  pylonCapInstanced.instanceMatrix.needsUpdate = true;
  pylonCapInstanced.computeBoundingSphere();
  cyberEnvGroup.add(pylonInstanced);
  cyberEnvGroup.add(pylonCapInstanced);

  // ============================================================================
  // 2. WIDE GREEN ENCLOSED ROBOTICS LAB ARENA (84m x 84m)
  // ============================================================================
  const gazeboEnvGroup = new THREE.Group();
  gazeboEnvGroup.visible = false;
  root.add(gazeboEnvGroup);

  const outerLabMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdce8e0,
      roughness: 0.85,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    }),
  );
  const outerLabFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(340, 340)),
    outerLabMat,
  );
  outerLabFloor.rotation.x = -Math.PI / 2;
  outerLabFloor.position.y = -0.02;
  outerLabFloor.receiveShadow = true;
  gazeboEnvGroup.add(outerLabFloor);

  const innerSize = gazeboHalfSize * 2;
  const gazeboMatFloor = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.gazeboFloorColor,
      roughness: 0.78,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  );
  const gazeboInnerFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(innerSize, innerSize)),
    gazeboMatFloor,
  );
  gazeboInnerFloor.rotation.x = -Math.PI / 2;
  gazeboInnerFloor.position.y = 0.0;
  gazeboInnerFloor.receiveShadow = true;
  gazeboEnvGroup.add(gazeboInnerFloor);

  const wallHeight = 3.4;
  const wallThickness = 1.4;
  const wallHalfSpan = gazeboHalfSize + wallThickness * 0.5;

  const aluRailMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.aluminumRailColor,
      roughness: 0.34,
      metalness: 0.72,
    }),
  );
  const wallPanelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6eef2,
      roughness: 0.45,
      metalness: 0.08,
    }),
  );
  const darkBracketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e242b,
      roughness: 0.48,
      metalness: 0.42,
    }),
  );
  const sensorBoxMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.6,
    }),
  );

  const longPanelGeo = trackGeo(
    new THREE.BoxGeometry(innerSize, wallHeight - 0.9, wallThickness * 0.65),
  );
  const longRailGeo = trackGeo(
    new THREE.BoxGeometry(innerSize + wallThickness * 2, 0.8, wallThickness),
  );
  const cornerPostGeo = trackGeo(
    new THREE.BoxGeometry(
      wallThickness * 1.2,
      wallHeight + 0.14,
      wallThickness * 1.2,
    ),
  );
  const baseTrimGeo = trackGeo(
    new THREE.BoxGeometry(
      innerSize + wallThickness * 2.4,
      0.48,
      wallThickness * 1.2,
    ),
  );

  const wallConfigs: Array<{
    x: number;
    z: number;
    rotY: number;
    hasSensors: boolean;
  }> = [
    { x: 0, z: -wallHalfSpan, rotY: 0, hasSensors: true },
    { x: 0, z: wallHalfSpan, rotY: Math.PI, hasSensors: true },
    { x: -wallHalfSpan, z: 0, rotY: Math.PI / 2, hasSensors: false },
    { x: wallHalfSpan, z: 0, rotY: -Math.PI / 2, hasSensors: false },
  ];

  wallConfigs.forEach((wc) => {
    const wallGrp = new THREE.Group();
    wallGrp.position.set(wc.x, 0, wc.z);
    wallGrp.rotation.y = wc.rotY;

    const panel = new THREE.Mesh(longPanelGeo, wallPanelMat);
    panel.position.y = (wallHeight - 0.9) * 0.5 + 0.22;
    panel.castShadow = true;
    panel.receiveShadow = true;
    wallGrp.add(panel);

    const topRail = new THREE.Mesh(longRailGeo, aluRailMat);
    topRail.position.y = wallHeight - 0.34;
    topRail.castShadow = true;
    wallGrp.add(topRail);

    const baseSkirt = new THREE.Mesh(baseTrimGeo, darkBracketMat);
    baseSkirt.position.y = 0.24;
    wallGrp.add(baseSkirt);

    [-1, 1].forEach((side) => {
      const gusset = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.3, 0.38, 1.3)),
        darkBracketMat,
      );
      gusset.position.set(
        side * (gazeboHalfSize - 0.75),
        wallHeight - 0.58,
        0.55,
      );
      gusset.rotation.y = Math.PI / 4;
      wallGrp.add(gusset);
    });

    if (wc.hasSensors) {
      [-16, 16].forEach((sx) => {
        const sensorHousing = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(3.8, 0.65, 1.5)),
          sensorBoxMat,
        );
        sensorHousing.position.set(sx, wallHeight - 0.25, 0);
        wallGrp.add(sensorHousing);
      });
    }

    gazeboEnvGroup.add(wallGrp);
  });

  [
    [-wallHalfSpan, -wallHalfSpan],
    [wallHalfSpan, -wallHalfSpan],
    [-wallHalfSpan, wallHalfSpan],
    [wallHalfSpan, wallHalfSpan],
  ].forEach(([cx, cz]) => {
    const post = new THREE.Mesh(cornerPostGeo, aluRailMat);
    post.position.set(cx, (wallHeight + 0.14) * 0.5, cz);
    post.castShadow = true;
    gazeboEnvGroup.add(post);
  });

  // ============================================================================
  // 2B. WIDE & 3X LONGER OBSTACLE RACE COURSE (Map 2: Đường đua - 112m x 272m)
  // ============================================================================
  const trackEnvGroup = new THREE.Group();
  trackEnvGroup.visible = false;
  root.add(trackEnvGroup);

  textures.racetrackGrassColor.repeat.set(140, 140);
  const trackGrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.racetrackGrassColor,
      roughness: 0.88,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    }),
  );
  const trackGround = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2400, 2400)),
    trackGrassMat,
  );
  trackGround.rotation.x = -Math.PI / 2;
  trackGround.position.y = 0;
  trackGround.receiveShadow = true;
  trackEnvGroup.add(trackGround);

  const trackTotalLen = trackLengthHalf * 2;
  textures.racetrackAsphaltColor.repeat.set(24, 2);
  const trackAsphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.racetrackAsphaltColor,
      roughness: 0.72,
      metalness: 0.06,
      side: THREE.DoubleSide,
    }),
  );
  const highwayMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(trackTotalLen, 52)),
    trackAsphaltMat,
  );
  highwayMesh.rotation.order = "YXZ";
  highwayMesh.rotation.x = -Math.PI / 2;
  highwayMesh.rotation.y = Math.PI / 2;
  highwayMesh.position.set(0, 0.025, 0);
  highwayMesh.receiveShadow = true;
  trackEnvGroup.add(highwayMesh);

  textures.racetrackCurbColor.repeat.set(68, 1);
  const trackCurbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.racetrackCurbColor,
      roughness: 0.55,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
  );
  [-27.0, 27.0].forEach((cx) => {
    const curb = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(trackTotalLen, 2.0)),
      trackCurbMat,
    );
    curb.rotation.order = "YXZ";
    curb.rotation.x = -Math.PI / 2;
    curb.rotation.y = Math.PI / 2;
    curb.position.set(cx, 0.042, 0);
    curb.receiveShadow = true;
    trackEnvGroup.add(curb);
  });

  // Checkered Finish Line Strip across full width at Z = finishLineZ (-124) & Start Strip
  const finishLineMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.checkeredFinishColor,
      roughness: 0.45,
      metalness: 0.05,
    }),
  );
  const finishLineMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(trackHalfW * 2 - 2, 3.6)),
    finishLineMat,
  );
  finishLineMesh.rotation.x = -Math.PI / 2;
  finishLineMesh.position.set(0, 0.056, finishLineZ);
  finishLineMesh.receiveShadow = true;
  trackEnvGroup.add(finishLineMesh);

  const startStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.5,
      metalness: 0.05,
    }),
  );
  const startStripMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(52, 1.4)),
    startStripMat,
  );
  startStripMesh.rotation.x = -Math.PI / 2;
  startStripMesh.position.set(0, 0.054, startPosZ + 3.2);
  trackEnvGroup.add(startStripMesh);

  // Side Racing Guardrails (256m long) + Start/Finish End Guardrails
  const railFenceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.4,
      metalness: 0.65,
    }),
  );
  const redSafetyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.4,
      metalness: 0.15,
    }),
  );
  const sideBeamGeo = trackGeo(new THREE.BoxGeometry(0.5, 0.55, trackTotalLen));
  const endBeamGeo = trackGeo(
    new THREE.BoxGeometry(trackHalfW * 2 + 0.5, 0.65, 0.6),
  );
  const fencePostGeo = trackGeo(new THREE.BoxGeometry(0.6, 1.45, 0.6));

  [-trackHalfW, trackHalfW].forEach((gx) => {
    const sideGrp = new THREE.Group();
    sideGrp.position.set(gx, 0, 0);
    const upper = new THREE.Mesh(sideBeamGeo, railFenceMat);
    upper.position.y = 1.1;
    upper.castShadow = true;
    sideGrp.add(upper);
    const lower = new THREE.Mesh(sideBeamGeo, redSafetyMat);
    lower.position.y = 0.48;
    sideGrp.add(lower);
    for (let pz = -trackLengthHalf + 6; pz <= trackLengthHalf - 6; pz += 12) {
      const post = new THREE.Mesh(fencePostGeo, darkBracketMat);
      post.position.set(0, 0.72, pz);
      sideGrp.add(post);
    }
    trackEnvGroup.add(sideGrp);
  });

  [-trackLengthHalf, trackLengthHalf].forEach((gz) => {
    const endGrp = new THREE.Group();
    endGrp.position.set(0, 0, gz);
    const upper = new THREE.Mesh(endBeamGeo, railFenceMat);
    upper.position.y = 1.15;
    endGrp.add(upper);
    const lower = new THREE.Mesh(endBeamGeo, redSafetyMat);
    lower.position.y = 0.48;
    endGrp.add(lower);
    trackEnvGroup.add(endGrp);
  });

  // ============================================================================
  // 3. DYNAMIC STAGE GROUP (Obstacles, 4 Completion Stations, Patrols, Lidar)
  // ============================================================================
  const stageGroup = new THREE.Group();
  root.add(stageGroup);

  const obstacles: ObstacleBox[] = [];
  const patrols: PatrolDrone[] = [];
  const stations: CompletionStation[] = [];
  const stageGeos: THREE.BufferGeometry[] = [];
  const stageMats: THREE.Material[] = [];

  const obsBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c2128,
      roughness: 0.44,
      metalness: 0.65,
    }),
  );
  const obsTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x92400e,
      emissiveIntensity: 0.55,
      roughness: 0.3,
      metalness: 0.5,
    }),
  );
  const hazardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.hazardStripeColor,
      roughness: 0.42,
      metalness: 0.25,
    }),
  );
  const containerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.containerWallColor,
      roughness: 0.48,
      metalness: 0.52,
    }),
  );
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.65,
      metalness: 0.12,
    }),
  );
  const safetyOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.36,
      metalness: 0.18,
    }),
  );
  const steelFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.75,
    }),
  );
  const droneBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a1419,
      roughness: 0.32,
      metalness: 0.78,
    }),
  );
  const droneGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
  );
  const droneStunMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );

  // Station state materials (Pending = bright amber/orange, Completed = bright emerald)
  const stationPendingCollarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.3,
    }),
  );
  const stationPendingPadMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const stationDoneCollarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 1.0,
      roughness: 0.2,
      metalness: 0.35,
    }),
  );
  const stationDonePadMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  // Real-time 72-Ray RPLIDAR Hit Point Cloud
  const lidarRayCount = 72;
  const lidarDotGeo = trackGeo(new THREE.SphereGeometry(0.14, 8, 8));
  const lidarDotMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x10ff99 }));
  const lidarDots = new THREE.InstancedMesh(
    lidarDotGeo,
    lidarDotMat,
    lidarRayCount,
  );
  lidarDots.frustumCulled = false;
  stageGroup.add(lidarDots);

  // Lidar Sonar Pulse Ring
  const pulseRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const pulseRingMesh = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.85, 1.05, 48)),
    pulseRingMat,
  );
  pulseRingMesh.rotation.x = -Math.PI / 2;
  pulseRingMesh.position.y = 0.08;
  pulseRingMesh.visible = false;
  stageGroup.add(pulseRingMesh);
  let pulseActive = false;
  let pulseProgress = 0;

  // Pooled Particle Burst System
  const particleCount = 48;
  const particleGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.2, 0.2));
  const particleMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const particleMesh = new THREE.InstancedMesh(
    particleGeo,
    particleMat,
    particleCount,
  );
  particleMesh.frustumCulled = false;
  const particles: BurstParticle[] = Array.from(
    { length: particleCount },
    () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.6,
      color: new THREE.Color(0x10b981),
    }),
  );
  for (let i = 0; i < particleCount; i++) {
    _dummy.position.set(0, -50, 0);
    _dummy.scale.setScalar(0.001);
    _dummy.updateMatrix();
    particleMesh.setMatrixAt(i, _dummy.matrix);
    particleMesh.setColorAt(i, _color.setHex(0x10b981));
  }
  particleMesh.instanceMatrix.needsUpdate = true;
  if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
  stageGroup.add(particleMesh);

  const clearStageEntities = () => {
    obstacles.length = 0;
    patrols.forEach((p) => stageGroup.remove(p.mesh));
    patrols.length = 0;
    stations.forEach((s) => stageGroup.remove(s.group));
    stations.length = 0;
    stageGeos.forEach((g) => g.dispose());
    stageGeos.length = 0;
    stageMats.forEach((m) => m.dispose());
    stageMats.length = 0;

    for (let i = stageGroup.children.length - 1; i >= 0; i--) {
      const child = stageGroup.children[i];
      if (
        child !== lidarDots &&
        child !== pulseRingMesh &&
        child !== particleMesh
      ) {
        stageGroup.remove(child);
      }
    }
  };

  const addObstacle = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    kind: ObstacleKind = "container",
  ) => {
    obstacles.push({ x, z, halfW: w * 0.5, halfD: d * 0.5, height: h });

    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    if (currentTheme === "gazebo") {
      if (kind === "barrier") {
        const footGeo = new THREE.BoxGeometry(w + 0.3, 0.42, d + 0.3);
        stageGeos.push(footGeo);
        const foot = new THREE.Mesh(footGeo, steelFrameMat);
        foot.position.y = 0.21;
        foot.castShadow = true;
        foot.receiveShadow = true;
        grp.add(foot);

        const bodyGeo = new THREE.BoxGeometry(w * 0.92, h - 0.75, d * 0.85);
        stageGeos.push(bodyGeo);
        const body = new THREE.Mesh(bodyGeo, hazardMat);
        body.position.y = 0.42 + (h - 0.75) * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        grp.add(body);

        const capGeo = new THREE.BoxGeometry(w, 0.34, d * 0.92);
        stageGeos.push(capGeo);
        const cap = new THREE.Mesh(capGeo, steelFrameMat);
        cap.position.y = h - 0.17;
        cap.castShadow = true;
        grp.add(cap);
      } else if (kind === "pillar") {
        const radius = Math.min(w, d) * 0.5;
        const baseGeo = new THREE.CylinderGeometry(
          radius * 1.05,
          radius * 1.12,
          0.5,
          8,
        );
        stageGeos.push(baseGeo);
        const base = new THREE.Mesh(baseGeo, concreteMat);
        base.position.y = 0.25;
        base.castShadow = true;
        base.receiveShadow = true;
        grp.add(base);

        const shaftGeo = new THREE.CylinderGeometry(
          radius * 0.82,
          radius * 0.88,
          h - 0.75,
          8,
        );
        stageGeos.push(shaftGeo);
        const shaft = new THREE.Mesh(shaftGeo, steelFrameMat);
        shaft.position.y = 0.5 + (h - 0.75) * 0.5;
        shaft.castShadow = true;
        grp.add(shaft);

        const collarGeo = new THREE.CylinderGeometry(
          radius * 0.86,
          radius * 0.86,
          0.52,
          8,
        );
        stageGeos.push(collarGeo);
        const collar = new THREE.Mesh(collarGeo, safetyOrangeMat);
        collar.position.y = h * 0.65;
        grp.add(collar);

        const domeGeo = new THREE.CylinderGeometry(
          radius * 0.58,
          radius * 0.84,
          0.3,
          8,
        );
        stageGeos.push(domeGeo);
        const dome = new THREE.Mesh(domeGeo, concreteMat);
        dome.position.y = h - 0.12;
        grp.add(dome);
      } else {
        const bodyGeo = new THREE.BoxGeometry(w, h - 0.22, d);
        stageGeos.push(bodyGeo);
        const body = new THREE.Mesh(bodyGeo, containerMat);
        body.position.y = (h - 0.22) * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        grp.add(body);

        const lidGeo = new THREE.BoxGeometry(w + 0.14, 0.24, d + 0.14);
        stageGeos.push(lidGeo);
        const lid = new THREE.Mesh(lidGeo, steelFrameMat);
        lid.position.y = h - 0.12;
        lid.castShadow = true;
        grp.add(lid);

        const cornerGeo = new THREE.BoxGeometry(0.45, h * 0.45, 0.45);
        stageGeos.push(cornerGeo);
        [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].forEach(([sx, sz]) => {
          const bumper = new THREE.Mesh(cornerGeo, safetyOrangeMat);
          bumper.position.set(
            sx * (w * 0.5 - 0.15),
            h * 0.225,
            sz * (d * 0.5 - 0.15),
          );
          grp.add(bumper);
        });
      }
    } else {
      const basePlinthGeo = new THREE.BoxGeometry(w + 0.28, 0.25, d + 0.28);
      stageGeos.push(basePlinthGeo);
      const plinth = new THREE.Mesh(basePlinthGeo, obsBodyMat);
      plinth.position.y = 0.125;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      grp.add(plinth);

      const bodyGeo = new THREE.BoxGeometry(w, h, d);
      stageGeos.push(bodyGeo);
      const body = new THREE.Mesh(bodyGeo, obsBodyMat);
      body.position.y = h * 0.5 + 0.2;
      body.castShadow = true;
      body.receiveShadow = true;
      grp.add(body);

      const trimGeo = new THREE.BoxGeometry(w + 0.06, 0.14, d + 0.06);
      stageGeos.push(trimGeo);
      const trim = new THREE.Mesh(trimGeo, obsTrimMat);
      trim.position.y = h + 0.22;
      grp.add(trim);
    }

    stageGroup.add(grp);
  };

  /**
   * Creates one of the 4 octagonal Completion Stations (Trạm hoàn thành)
   * matching the 4 circled pillar positions. Includes a central octagonal totem
   * and a wide ground docking ring so JetBot cleanly triggers completion when driving up to it!
   */
  const addCompletionStation = (x: number, z: number, index: number) => {
    // Small inner core collision so JetBot docks right up against the totem cleanly
    const stationObs: ObstacleBox = {
      x,
      z,
      halfW: 0.85,
      halfD: 0.85,
      height: 3.3,
    };
    obstacles.push(stationObs);

    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    // Wide docking pad ring on the floor (JetBot activates station inside r = 4.5m)
    const padGeo = new THREE.RingGeometry(2.6, 3.6, 32);
    stageGeos.push(padGeo);
    const padRing = new THREE.Mesh(padGeo, stationPendingPadMat);
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.y = 0.03;
    grp.add(padRing);

    // Octagonal pedestal base
    const baseGeo = new THREE.CylinderGeometry(1.35, 1.48, 0.45, 8);
    stageGeos.push(baseGeo);
    const base = new THREE.Mesh(baseGeo, concreteMat);
    base.position.y = 0.225;
    base.castShadow = true;
    base.receiveShadow = true;
    grp.add(base);

    // Steel station tower
    const shaftGeo = new THREE.CylinderGeometry(1.05, 1.12, 2.2, 8);
    stageGeos.push(shaftGeo);
    const shaft = new THREE.Mesh(shaftGeo, steelFrameMat);
    shaft.position.y = 1.55;
    shaft.castShadow = true;
    grp.add(shaft);

    // Glowing status collar band (amber -> turns emerald when completed)
    const collarGeo = new THREE.CylinderGeometry(1.12, 1.12, 0.56, 8);
    stageGeos.push(collarGeo);
    const collar = new THREE.Mesh(collarGeo, stationPendingCollarMat);
    collar.position.y = 2.05;
    grp.add(collar);

    // Floating rotating beacon crystal above station tower
    const beaconGeo = new THREE.OctahedronGeometry(0.62, 0);
    stageGeos.push(beaconGeo);
    const beacon = new THREE.Mesh(beaconGeo, stationPendingCollarMat);
    beacon.position.y = 3.65;
    beacon.castShadow = true;
    grp.add(beacon);

    // Top dome cap
    const domeGeo = new THREE.CylinderGeometry(0.75, 1.08, 0.32, 8);
    stageGeos.push(domeGeo);
    const dome = new THREE.Mesh(domeGeo, concreteMat);
    dome.position.y = 2.81;
    grp.add(dome);

    stageGroup.add(grp);
    stations.push({
      group: grp,
      beacon,
      collar,
      padRing,
      obstacle: stationObs,
      x,
      z,
      completed: false,
      index,
    });
  };

  const markStationCompleted = (station: CompletionStation) => {
    if (station.completed) return;
    station.completed = true;
    station.collar.material = stationDoneCollarMat;
    station.beacon.material = stationDoneCollarMat;
    station.padRing.material = stationDonePadMat;
  };

  const resetStation = (station: CompletionStation) => {
    station.completed = false;
    station.collar.material = stationPendingCollarMat;
    station.beacon.material = stationPendingCollarMat;
    station.padRing.material = stationPendingPadMat;
  };

  const resetAllStations = () => {
    for (const st of stations) {
      resetStation(st);
    }
  };

  const setStationPosition = (
    x: number,
    z: number,
    stationIndex = 0,
  ) => {
    const idx = Math.max(
      0,
      Math.min(circuitStationPositions.length - 1, stationIndex),
    );
    const limit =
      currentTheme === "gazebo" ? gazeboHalfSize - 4.5 : arenaRadius - 5;
    let clampedX = Math.max(-limit, Math.min(limit, x));
    let clampedZ = Math.max(-limit, Math.min(limit, z));
    if (currentTheme === "cyber") {
      const r = Math.hypot(clampedX, clampedZ);
      if (r > limit) {
        clampedX = (clampedX / r) * limit;
        clampedZ = (clampedZ / r) * limit;
      }
    }
    circuitStationPositions[idx].x = clampedX;
    circuitStationPositions[idx].z = clampedZ;

    const st = stations[idx];
    if (st) {
      st.x = clampedX;
      st.z = clampedZ;
      st.obstacle.x = clampedX;
      st.obstacle.z = clampedZ;
      st.group.position.set(clampedX, 0, clampedZ);
      resetStation(st);
    }
    return { x: clampedX, z: clampedZ };
  };

  const addPatrolDrone = (
    originX: number,
    originZ: number,
    axis: "x" | "z",
    range: number,
    speed: number,
    phase: number,
  ) => {
    const trackLen = range * 2 + 1.4;
    const trackGeo = new THREE.PlaneGeometry(
      axis === "x" ? trackLen : 0.28,
      axis === "z" ? trackLen : 0.28,
    );
    stageGeos.push(trackGeo);
    const trackMatLocal = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    stageMats.push(trackMatLocal);
    const trackPlane = new THREE.Mesh(trackGeo, trackMatLocal);
    trackPlane.rotation.x = -Math.PI / 2;
    trackPlane.position.set(originX, 0.02, originZ);
    stageGroup.add(trackPlane);

    const droneGrp = new THREE.Group();
    droneGrp.position.set(originX, 0, originZ);

    const hullGeo = new THREE.CylinderGeometry(0.95, 1.15, 0.9, 8);
    stageGeos.push(hullGeo);
    const hull = new THREE.Mesh(hullGeo, droneBodyMat);
    hull.position.y = 0.65;
    hull.castShadow = true;
    droneGrp.add(hull);

    const ringGeo = new THREE.TorusGeometry(1.05, 0.09, 8, 24);
    stageGeos.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, droneGlowMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.72;
    droneGrp.add(ring);

    const domeGeo = new THREE.SphereGeometry(0.45, 12, 10);
    stageGeos.push(domeGeo);
    const dome = new THREE.Mesh(domeGeo, droneGlowMat);
    dome.position.y = 1.15;
    droneGrp.add(dome);

    stageGroup.add(droneGrp);
    patrols.push({
      mesh: droneGrp,
      ringMesh: ring,
      axis,
      originX,
      originZ,
      range,
      speed,
      phase,
      x: originX,
      z: originZ,
      radius: 1.25,
      stunTimer: 0,
    });
  };

  const addFinishGantryArch = () => {
    const gantryGrp = new THREE.Group();
    gantryGrp.position.set(0, 0, finishLineZ);

    [-28.5, 28.5].forEach((xOff) => {
      obstacles.push({
        x: xOff,
        z: finishLineZ,
        halfW: 1.0,
        halfD: 1.0,
        height: 6.6,
      });

      const footGeo = new THREE.BoxGeometry(2.0, 0.55, 2.0);
      stageGeos.push(footGeo);
      const foot = new THREE.Mesh(footGeo, concreteMat);
      foot.position.set(xOff, 0.275, 0);
      foot.castShadow = true;
      gantryGrp.add(foot);

      const postGeo = new THREE.BoxGeometry(1.0, 6.2, 1.0);
      stageGeos.push(postGeo);
      const post = new THREE.Mesh(postGeo, steelFrameMat);
      post.position.set(xOff, 3.35, 0);
      post.castShadow = true;
      gantryGrp.add(post);

      const accentGeo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
      stageGeos.push(accentGeo);
      const accent = new THREE.Mesh(accentGeo, redSafetyMat);
      accent.position.set(xOff, 1.2, 0);
      gantryGrp.add(accent);
    });

    const bridgeGeo = new THREE.BoxGeometry(59.0, 1.1, 1.4);
    stageGeos.push(bridgeGeo);
    const bridge = new THREE.Mesh(bridgeGeo, steelFrameMat);
    bridge.position.set(0, 6.45, 0);
    bridge.castShadow = true;
    gantryGrp.add(bridge);

    const bannerGeo = new THREE.BoxGeometry(42.0, 0.96, 1.56);
    stageGeos.push(bannerGeo);
    const banner = new THREE.Mesh(bannerGeo, finishLineMat);
    banner.position.set(0, 6.45, 0);
    gantryGrp.add(banner);

    const lampGeo = new THREE.SphereGeometry(0.36, 12, 10);
    stageGeos.push(lampGeo);
    [-12, 0, 12].forEach((lx) => {
      const lamp = new THREE.Mesh(lampGeo, stationDoneCollarMat);
      lamp.position.set(lx, 6.45, 0.9);
      gantryGrp.add(lamp);
    });

    stageGroup.add(gantryGrp);
  };

  const addStartGateMarkers = () => {
    [-28.5, 28.5].forEach((xOff) => {
      const postGrp = new THREE.Group();
      postGrp.position.set(xOff, 0, startPosZ + 3.2);
      const pGeo = new THREE.CylinderGeometry(0.5, 0.6, 3.5, 8);
      stageGeos.push(pGeo);
      const pMesh = new THREE.Mesh(pGeo, steelFrameMat);
      pMesh.position.y = 1.75;
      postGrp.add(pMesh);
      const topGeo = new THREE.SphereGeometry(0.45, 12, 10);
      stageGeos.push(topGeo);
      const topMesh = new THREE.Mesh(topGeo, stationPendingCollarMat);
      topMesh.position.y = 3.75;
      postGrp.add(topMesh);
      stageGroup.add(postGrp);
    });
  };

  const addTrackGrandstand = (x: number, z: number, rotY: number) => {
    const gsGrp = new THREE.Group();
    gsGrp.position.set(x, 0, z);
    gsGrp.rotation.y = rotY;

    const baseGeo = new THREE.BoxGeometry(22.0, 0.45, 5.0);
    stageGeos.push(baseGeo);
    const base = new THREE.Mesh(baseGeo, concreteMat);
    base.position.y = 0.225;
    base.receiveShadow = true;
    gsGrp.add(base);

    [0, 1, 2].forEach((tier) => {
      const tierGeo = new THREE.BoxGeometry(21.0, 0.72, 1.35);
      stageGeos.push(tierGeo);
      const mesh = new THREE.Mesh(
        tierGeo,
        tier === 1 ? redSafetyMat : steelFrameMat,
      );
      mesh.position.set(0, 0.8 + tier * 0.72, -1.45 + tier * 1.35);
      mesh.castShadow = true;
      gsGrp.add(mesh);
    });

    [-8.5, 0, 8.5].forEach((sx) => {
      const strutGeo = new THREE.BoxGeometry(0.38, 4.2, 0.38);
      stageGeos.push(strutGeo);
      const strut = new THREE.Mesh(strutGeo, steelFrameMat);
      strut.position.set(sx, 2.4, 1.9);
      gsGrp.add(strut);
    });
    const canopyGeo = new THREE.BoxGeometry(22.2, 0.3, 5.4);
    stageGeos.push(canopyGeo);
    const canopy = new THREE.Mesh(canopyGeo, concreteMat);
    canopy.position.set(0, 4.5, 0.1);
    canopy.rotation.x = -0.14;
    canopy.castShadow = true;
    gsGrp.add(canopy);

    stageGroup.add(gsGrp);
  };

  const addTireStack = (x: number, z: number) => {
    obstacles.push({ x, z, halfW: 1.5, halfD: 1.5, height: 1.5 });
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    const tireGeo = new THREE.TorusGeometry(0.95, 0.42, 10, 20);
    stageGeos.push(tireGeo);
    [0, 1].forEach((layer) => {
      const mesh = new THREE.Mesh(
        tireGeo,
        layer === 0 ? redSafetyMat : concreteMat,
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = 0.42 + layer * 0.76;
      mesh.castShadow = true;
      grp.add(mesh);
    });
    stageGroup.add(grp);
  };

  const addTrackObstacleVariant = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    kind: ObstacleKind,
  ) => {
    // Track obstacles keep using industrial lab styling even if theme was cyber
    const prevTheme = currentTheme;
    currentTheme = "gazebo";
    addObstacle(x, z, w, d, h, kind);
    currentTheme = prevTheme;
  };

  const loadStage = (stage: number): number => {
    currentStage = stage;
    clearStageEntities();

    if (currentMap === "track") {
      // Map 2: Đường đua — NO completion stations! Wide 112m x 272m obstacle course from Start (+122) to Finish (-124)
      addFinishGantryArch();
      addStartGateMarkers();

      // Trackside grandstands outside the outer guardrails
      addTrackGrandstand(-63, 60, Math.PI / 2);
      addTrackGrandstand(63, -8, -Math.PI / 2);
      addTrackGrandstand(-63, -72, Math.PI / 2);
      addTrackGrandstand(63, -108, -Math.PI / 2);

      // Progressive wide-lane obstacle course (guaranteed >= 14m open corridors)
      const rowCount = Math.min(15, 9 + stage);
      const startObsZ = 98;
      const endObsZ = -98;
      const stepZ = (startObsZ - endObsZ) / Math.max(1, rowCount - 1);

      for (let r = 0; r < rowCount; r++) {
        const z = startObsZ - r * stepZ;
        const pattern = (r + stage) % 5;

        if (pattern === 0) {
          addTrackObstacleVariant(-12, z, 14.0, 3.2, 2.5, "barrier");
          addTrackObstacleVariant(34, z, 8.5, 4.0, 3.2, "container");
          addTireStack(16, z);
        } else if (pattern === 1) {
          addTrackObstacleVariant(12, z, 12.5, 3.8, 3.2, "container");
          addTrackObstacleVariant(-34, z, 8.5, 4.0, 3.2, "container");
          addTireStack(-16, z);
        } else if (pattern === 2) {
          addTrackObstacleVariant(0, z, 12.0, 3.2, 2.6, "barrier");
          addTireStack(-38, z);
          addTireStack(38, z);
        } else if (pattern === 3) {
          addTrackObstacleVariant(-20, z, 9.5, 3.6, 2.8, "container");
          addTrackObstacleVariant(20, z, 9.5, 3.6, 2.8, "container");
        } else {
          addTrackObstacleVariant(-14, z, 3.0, 3.0, 3.0, "pillar");
          addTrackObstacleVariant(14, z, 3.0, 3.0, 3.0, "pillar");
          addTrackObstacleVariant(-38, z, 8.0, 3.0, 2.6, "barrier");
          addTrackObstacleVariant(38, z, 8.0, 3.0, 2.6, "barrier");
        }
      }

      // Moving patrol obstacles across the track from Stage 1+
      const droneCount = Math.min(5, stage + 1);
      const speed = Math.min(1.85, 0.95 + stage * 0.18);
      const firstDz = 46;
      const stepDz = droneCount > 1 ? 108 / (droneCount - 1) : 0;
      for (let d = 0; d < droneCount; d++) {
        const dz = firstDz - d * stepDz;
        addPatrolDrone(0, dz, "x", 20, speed, d * 1.65);
      }

      return 0;
    }

    if (currentTheme === "gazebo") {
      // Map 1: Vòng đua — 4 Completion Stations at original positions
      circuitStationPositions.forEach((pos, idx) => {
        addCompletionStation(pos.x, pos.z, idx + 1);
      });

      // Varied obstacles blocking paths across the wide green arena
      addObstacle(-14, -12, 3.2, 10.5, 2.6, "barrier");
      addObstacle(15, -14, 10.5, 3.2, 2.6, "barrier");
      addObstacle(-15, 14, 10.5, 3.2, 2.6, "barrier");
      addObstacle(14, 12, 3.2, 10.5, 2.6, "barrier");

      addObstacle(-27, -25, 6.4, 4.2, 3.6, "container");
      addObstacle(27, -26, 4.6, 6.8, 3.6, "container");
      addObstacle(-27, 26, 4.6, 6.8, 3.6, "container");
      addObstacle(27, 25, 6.4, 4.2, 3.6, "container");

      addObstacle(-8, 29, 7.5, 2.8, 2.5, "barrier");
      addObstacle(8, -29, 7.5, 2.8, 2.5, "barrier");
      addObstacle(-33, -8, 3.4, 7.2, 3.2, "container");
      addObstacle(33, 8, 3.4, 7.2, 3.2, "container");

      addObstacle(-10, -2, 2.4, 2.4, 2.9, "pillar");
      addObstacle(10, 2, 2.4, 2.4, 2.9, "pillar");

      return stations.length;
    }

    // CYBER ARENA LAYOUT: 4 Completion Stations + Obstacles
    circuitStationPositions.forEach((pos, idx) => {
      addCompletionStation(pos.x, pos.z, idx + 1);
    });

    addObstacle(-11, 10, 3.4, 3.4, 2.6);
    addObstacle(11, 10, 3.4, 3.4, 2.6);
    addObstacle(-11, -10, 4.2, 3.0, 2.8);
    addObstacle(11, -10, 4.2, 3.0, 2.8);
    addObstacle(0, 30, 7.0, 2.6, 2.8);
    addObstacle(0, -30, 7.0, 2.6, 2.8);
    addObstacle(-31, 0, 2.8, 6.2, 2.6);
    addObstacle(31, 0, 2.8, 6.2, 2.6);
    addObstacle(-24, -22, 3.8, 3.8, 3.0);
    addObstacle(24, -22, 3.8, 3.8, 3.0);
    addObstacle(-24, 22, 3.8, 3.8, 3.0);
    addObstacle(24, 22, 3.8, 3.8, 3.0);

    return stations.length;
  };

  const syncEnvVisibility = () => {
    if (currentMap === "track") {
      trackEnvGroup.visible = true;
      cyberEnvGroup.visible = false;
      gazeboEnvGroup.visible = false;
    } else {
      trackEnvGroup.visible = false;
      cyberEnvGroup.visible = currentTheme === "cyber";
      gazeboEnvGroup.visible = currentTheme === "gazebo";
    }
  };

  const setTheme = (theme: ArenaTheme) => {
    if (currentTheme === theme) return;
    currentTheme = theme;
    syncEnvVisibility();
    loadStage(currentStage);
  };

  const setMap = (map: ArenaMap) => {
    if (currentMap === map) return;
    currentMap = map;
    syncEnvVisibility();
    loadStage(currentStage);
  };

  const setGameObjectsVisible = (visible: boolean) => {
    stageGroup.visible = visible;
  };

  const triggerLidarPulse = (botX: number, botZ: number) => {
    pulseActive = true;
    pulseProgress = 0;
    pulseRingMesh.position.set(botX, 0.12, botZ);
    pulseRingMesh.scale.setScalar(1);
    pulseRingMesh.visible = true;

    for (const p of patrols) {
      const dx = p.x - botX;
      const dz = p.z - botZ;
      if (dx * dx + dz * dz < 16 * 16) {
        p.stunTimer = 2.6;
        p.ringMesh.material = droneStunMat;
      }
    }
  };

  const spawnBurst = (x: number, y: number, z: number, hexColor: number) => {
    let spawned = 0;
    for (let i = 0; i < particleCount && spawned < 16; i++) {
      const p = particles[i];
      if (!p.active) {
        const theta = (spawned / 16) * Math.PI * 2 + Math.random() * 0.3;
        const spd = 3.2 + Math.random() * 4.5;
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = Math.cos(theta) * spd;
        p.vy = 2.5 + Math.random() * 4.2;
        p.vz = Math.sin(theta) * spd;
        p.life = 0;
        p.maxLife = 0.45 + Math.random() * 0.3;
        p.color.setHex(hexColor);
        spawned++;
      }
    }
  };

  const updateArena = (dt: number, elapsed: number) => {
    for (const p of patrols) {
      if (p.stunTimer > 0) {
        p.stunTimer = Math.max(0, p.stunTimer - dt);
        if (p.stunTimer === 0) {
          p.ringMesh.material = droneGlowMat;
        }
      } else {
        p.phase += dt * p.speed;
      }
      const offset = Math.sin(p.phase) * p.range;
      p.x = p.originX + (p.axis === "x" ? offset : 0);
      p.z = p.originZ + (p.axis === "z" ? offset : 0);
      p.mesh.position.set(p.x, 0, p.z);
      p.mesh.rotation.y += dt * (p.stunTimer > 0 ? 0.5 : 3.2);
    }

    for (const st of stations) {
      st.beacon.rotation.y += dt * (st.completed ? 2.6 : 1.5);
      st.beacon.position.y =
        (st.completed ? 3.85 : 3.65) + Math.sin(elapsed * 2.5 + st.index) * 0.14;
    }

    if (pulseActive) {
      pulseProgress += dt * 1.65;
      if (pulseProgress >= 1) {
        pulseActive = false;
        pulseRingMesh.visible = false;
      } else {
        const s = 1 + pulseProgress * 17;
        pulseRingMesh.scale.setScalar(s);
        pulseRingMat.opacity = (1 - pulseProgress) * 0.72;
      }
    }

    let particlesDirty = false;
    for (let i = 0; i < particleCount; i++) {
      const p = particles[i];
      if (!p.active) continue;
      particlesDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 12 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const ratio = 1 - p.life / p.maxLife;
      _dummy.position.set(p.x, Math.max(0.08, p.y), p.z);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.setScalar(ratio);
      _dummy.updateMatrix();
      particleMesh.setMatrixAt(i, _dummy.matrix);
      particleMesh.setColorAt(i, p.color);
    }
    if (particlesDirty) {
      particleMesh.instanceMatrix.needsUpdate = true;
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
    }
  };

  const computeLidarScan = (
    botX: number,
    botZ: number,
    botYaw: number,
    rayDistancesOut: number[],
  ): number => {
    const maxRange = 26;
    let minDist = maxRange;

    for (let i = 0; i < lidarRayCount; i++) {
      const localAngle = (i / lidarRayCount) * Math.PI * 2;
      const worldAngle = botYaw + localAngle;
      const dx = Math.sin(worldAngle);
      const dz = Math.cos(worldAngle);

      let bestDist = maxRange;

      for (let o = 0; o < obstacles.length; o++) {
        const d = rayIntersectAABB(botX, botZ, dx, dz, obstacles[o], bestDist);
        if (d < bestDist) bestDist = d;
      }

      for (let p = 0; p < patrols.length; p++) {
        const d = rayIntersectCircle(
          botX,
          botZ,
          dx,
          dz,
          patrols[p].x,
          patrols[p].z,
          patrols[p].radius,
          bestDist,
        );
        if (d < bestDist) bestDist = d;
      }

      if (currentMap === "track") {
        if (Math.abs(dx) > 1e-6) {
          const tx =
            dx > 0 ? (trackHalfW - botX) / dx : (-trackHalfW - botX) / dx;
          if (tx > 0.2 && tx < bestDist) bestDist = tx;
        }
        if (Math.abs(dz) > 1e-6) {
          const tz =
            dz > 0
              ? (trackLengthHalf - botZ) / dz
              : (-trackLengthHalf - botZ) / dz;
          if (tz > 0.2 && tz < bestDist) bestDist = tz;
        }
      } else if (currentTheme === "gazebo") {
        if (Math.abs(dx) > 1e-6) {
          const tx =
            dx > 0 ? (gazeboHalfSize - botX) / dx : (-gazeboHalfSize - botX) / dx;
          if (tx > 0.2 && tx < bestDist) bestDist = tx;
        }
        if (Math.abs(dz) > 1e-6) {
          const tz =
            dz > 0 ? (gazeboHalfSize - botZ) / dz : (-gazeboHalfSize - botZ) / dz;
          if (tz > 0.2 && tz < bestDist) bestDist = tz;
        }
      } else {
        const b = 2 * (botX * dx + botZ * dz);
        const c = botX * botX + botZ * botZ - arenaRadius * arenaRadius;
        const disc = b * b - 4 * c;
        if (disc >= 0) {
          const t = (-b + Math.sqrt(disc)) * 0.5;
          if (t > 0.5 && t < bestDist) bestDist = t;
        }
      }

      rayDistancesOut[i] = bestDist;
      if (bestDist < minDist) minDist = bestDist;

      const hx = botX + dx * bestDist;
      const hz = botZ + dz * bestDist;
      _dummy.position.set(hx, 1.35, hz);
      const hitObstacle = bestDist < maxRange - 0.1;
      _dummy.scale.setScalar(hitObstacle ? 1.15 : 0.4);
      _dummy.updateMatrix();
      lidarDots.setMatrixAt(i, _dummy.matrix);

      if (bestDist < 4.2) {
        _color.setHex(0xf43f5e);
      } else if (bestDist < 10.0) {
        _color.setHex(0xf59e0b);
      } else {
        _color.setHex(0x6ee7b7);
      }
      lidarDots.setColorAt(i, _color);
    }

    lidarDots.instanceMatrix.needsUpdate = true;
    if (lidarDots.instanceColor) lidarDots.instanceColor.needsUpdate = true;
    return minDist;
  };

  loadStage(1);
  setGameObjectsVisible(false);

  const dispose = () => {
    clearStageEntities();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    arenaRadius,
    gazeboHalfSize,
    trackHalfW,
    trackLengthHalf,
    startPosZ,
    finishLineZ,
    obstacles,
    patrols,
    stations,
    setTheme,
    setMap,
    loadStage,
    setGameObjectsVisible,
    updateArena,
    markStationCompleted,
    resetStation,
    resetAllStations,
    setStationPosition,
    computeLidarScan,
    triggerLidarPulse,
    spawnBurst,
    dispose,
  };
}
