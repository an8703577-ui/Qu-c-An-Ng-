import * as THREE from "three";
import { CHASSIS_FINISHES } from "../data/jetbotParts";
import type { ChassisFinish, JetBotPartId } from "../types/jetbot";
import type { ProceduralTextureSet } from "./proceduralTextures";

export interface JetBotRig {
  root: THREE.Group;
  leftWheel: THREE.Group;
  rightWheel: THREE.Group;
  casterFront: THREE.Mesh;
  casterBack: THREE.Mesh;
  lidarTurret: THREE.Group;
  lidarBeamMesh: THREE.Mesh;
  cameraConeMesh: THREE.Mesh;
  chassisMaterial: THREE.MeshStandardMaterial;
  partGroups: Map<JetBotPartId, THREE.Group>;
  interactiveMeshes: THREE.Object3D[];
  setExplodeFactor: (factor: number) => void;
  setChassisFinish: (finish: ChassisFinish) => void;
  setHighlightedPart: (partId: JetBotPartId | null) => void;
  setSensorOverlaysVisible: (lidarVisible: boolean, cameraConeVisible: boolean) => void;
  dispose: () => void;
}

/**
 * Builds the circular base chassis 2D profile with symmetrical left/right wheel-well cutouts.
 */
function createBasePlateShape(): THREE.Shape {
  const R = 2.45;
  const notchHalfZ = 0.96;
  const notchX = 1.66;
  const angle = Math.asin(notchHalfZ / R);

  const shape = new THREE.Shape();
  // Start at top-right notch corner and trace counter-clockwise in XY (extruded along Z, then rotated)
  shape.moveTo(notchX, notchHalfZ);
  shape.lineTo(R * Math.cos(angle), notchHalfZ);
  // Front arc (from +angle to PI - angle)
  shape.absarc(0, 0, R, angle, Math.PI - angle, false);
  // Left wheel notch
  shape.lineTo(-notchX, notchHalfZ);
  shape.lineTo(-notchX, -notchHalfZ);
  shape.lineTo(-R * Math.cos(angle), -notchHalfZ);
  // Back arc (from PI + angle to 2*PI - angle)
  shape.absarc(0, 0, R, Math.PI + angle, Math.PI * 2 - angle, false);
  // Right wheel notch
  shape.lineTo(notchX, -notchHalfZ);
  shape.closePath();

  return shape;
}

function createWheelAssembly(
  side: "left" | "right",
  rubberMat: THREE.MeshStandardMaterial,
  rimMat: THREE.MeshStandardMaterial,
  metalMat: THREE.MeshStandardMaterial,
  geometries: THREE.BufferGeometry[],
): THREE.Group {
  const wheelGroup = new THREE.Group();
  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Main rubber tire core
  const tireGeo = trackGeom(new THREE.CylinderGeometry(0.76, 0.76, 0.42, 32));
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, rubberMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  // 16 knobby rubber lugs around circumference (matching screenshot tread)
  const lugGeo = trackGeom(new THREE.BoxGeometry(0.41, 0.085, 0.14));
  const lugCount = 16;
  for (let i = 0; i < lugCount; i++) {
    const theta = (i / lugCount) * Math.PI * 2;
    const lug = new THREE.Mesh(lugGeo, rubberMat);
    lug.position.set(0, Math.cos(theta) * 0.775, Math.sin(theta) * 0.775);
    lug.rotation.x = theta;
    lug.castShadow = true;
    wheelGroup.add(lug);
  }

  // Blue anodized outer rim ring + inner dish
  const rimOuterGeo = trackGeom(new THREE.CylinderGeometry(0.55, 0.55, 0.435, 24));
  rimOuterGeo.rotateZ(Math.PI / 2);
  const rimOuter = new THREE.Mesh(rimOuterGeo, rimMat);
  wheelGroup.add(rimOuter);

  // 6 metallic spokes protruding slightly
  const spokeGeo = trackGeom(new THREE.BoxGeometry(0.45, 0.96, 0.09));
  for (let s = 0; s < 3; s++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.rotation.x = (s * Math.PI) / 3;
    wheelGroup.add(spoke);
  }

  // Center brushed-steel axle hub
  const hubGeo = trackGeom(new THREE.CylinderGeometry(0.15, 0.15, 0.47, 16));
  hubGeo.rotateZ(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, metalMat);
  wheelGroup.add(hubMesh);

  // Axle shaft connecting inward toward chassis motor
  const shaftGeo = trackGeom(new THREE.CylinderGeometry(0.06, 0.06, 0.46, 12));
  shaftGeo.rotateZ(Math.PI / 2);
  const shaft = new THREE.Mesh(shaftGeo, metalMat);
  shaft.position.x = side === "left" ? 0.25 : -0.25;
  wheelGroup.add(shaft);

  return wheelGroup;
}

export function buildJetBotModel(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): JetBotRig {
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

  const root = new THREE.Group();
  root.name = "JetBotRoot";

  // Calibrated PBR Materials (varied roughness & metalness across adjacent parts)
  const chassisMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: CHASSIS_FINISHES.emerald.hex,
      roughness: CHASSIS_FINISHES.emerald.roughness,
      metalness: CHASSIS_FINISHES.emerald.metalness,
      roughnessMap: textures.chassisRoughness,
    }),
  );

  const deckDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2a26,
      roughness: 0.56,
      metalness: 0.12,
      roughnessMap: textures.chassisRoughness,
    }),
  );

  const matteBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x171a1f,
      roughness: 0.62,
      metalness: 0.18,
    }),
  );

  const rubberTireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x202327,
      roughness: 0.86,
      metalness: 0.04,
      bumpMap: textures.tireBump,
      bumpScale: 0.03,
    }),
  );

  const blueRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.22,
      metalness: 0.85,
    }),
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2b644,
      roughness: 0.2,
      metalness: 0.92,
    }),
  );

  const aluminumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.24,
      metalness: 0.88,
    }),
  );

  const heatsinkDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22262b,
      roughness: 0.28,
      metalness: 0.82,
    }),
  );

  const pcbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.jetsonPcbColor,
      bumpMap: textures.jetsonPcbBump,
      bumpScale: 0.015,
      roughness: 0.42,
      metalness: 0.26,
    }),
  );

  const ribbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.ribbonColor,
      roughness: 0.48,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );

  const cameraGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b253a,
      roughness: 0.05,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      ior: 1.55,
      transmission: isSoftwareGl ? 0 : 0.72,
      transparent: true,
      opacity: isSoftwareGl ? 0.65 : 1,
    }),
  );

  const batteryWrapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.15,
    }),
  );

  const wireRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5, metalness: 0.05 }),
  );
  const wireYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.05 }),
  );

  const partGroups = new Map<JetBotPartId, THREE.Group>();
  const interactiveMeshes: THREE.Object3D[] = [];
  const originalEmissives = new Map<THREE.Material, THREE.Color>();

  const registerPart = (id: JetBotPartId, baseY: number, explodeOffsetY: number) => {
    const grp = new THREE.Group();
    grp.position.y = baseY;
    grp.userData.partId = id;
    grp.userData.baseY = baseY;
    grp.userData.explodeOffsetY = explodeOffsetY;
    partGroups.set(id, grp);
    root.add(grp);
    return grp;
  };

  const tagInteractive = (group: THREE.Group, partId: JetBotPartId) => {
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.userData.partId = partId;
        mesh.layers.enable(1);
        interactiveMeshes.push(mesh);
      }
    });
  };

  // Contact shadow disc grounded at y = 0.015
  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );
  const shadowPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(6.8, 6.8)),
    contactShadowMat,
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  root.add(shadowPlane);

  // 1. BASE CHASSIS PLATE (y = 0.65, wheel center at y = 0.80)
  const baseChassisGrp = registerPart("base_chassis", 0.65, -0.75);
  const baseShape = createBasePlateShape();
  const basePlateGeo = trackGeo(
    new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 36,
    }),
  );
  basePlateGeo.rotateX(Math.PI / 2);
  const basePlateMesh = new THREE.Mesh(basePlateGeo, chassisMaterial);
  basePlateMesh.position.y = 0.07;
  basePlateMesh.castShadow = true;
  basePlateMesh.receiveShadow = true;
  baseChassisGrp.add(basePlateMesh);

  // Decorative front bumper trim
  const trimGeo = trackGeo(new THREE.TorusGeometry(2.43, 0.028, 8, 40, Math.PI * 0.52));
  trimGeo.rotateX(Math.PI / 2);
  trimGeo.rotateY(-Math.PI * 0.26);
  const frontTrim = new THREE.Mesh(trimGeo, matteBlackMat);
  frontTrim.position.y = 0.01;
  baseChassisGrp.add(frontTrim);
  tagInteractive(baseChassisGrp, "base_chassis");

  // 2. DRIVE WHEELS & MOTOR GEARBOXES (y = 0.80 so wheel radius 0.80 sits flush at y = 0)
  const driveWheelsGrp = registerPart("drive_wheels", 0.8, -0.35);
  const leftWheel = createWheelAssembly(
    "left",
    rubberTireMat,
    blueRimMat,
    aluminumMat,
    geometries,
  );
  leftWheel.position.set(-2.12, 0, 0);
  driveWheelsGrp.add(leftWheel);

  const rightWheel = createWheelAssembly(
    "right",
    rubberTireMat,
    blueRimMat,
    aluminumMat,
    geometries,
  );
  rightWheel.position.set(2.12, 0, 0);
  driveWheelsGrp.add(rightWheel);

  // Motor gearbox blocks mounted inboard inside the wheel cutouts
  const motorGeo = trackGeo(new THREE.BoxGeometry(0.66, 0.34, 0.42));
  [-1.34, 1.34].forEach((mx) => {
    const motor = new THREE.Mesh(motorGeo, aluminumMat);
    motor.position.set(mx, -0.05, 0);
    motor.castShadow = true;
    driveWheelsGrp.add(motor);
  });
  tagInteractive(driveWheelsGrp, "drive_wheels");

  // 3. FRONT & BACK CASTER ROLLERS (sphere radius 0.27 at y = 0.27 -> flush with y = 0)
  const casterGrp = registerPart("caster_wheels", 0.27, -1.1);
  const casterGeo = trackGeo(new THREE.SphereGeometry(0.27, 20, 16));
  const housingGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.24, 16));

  const casterFront = new THREE.Mesh(casterGeo, aluminumMat);
  casterFront.position.set(0, 0, 1.78);
  casterFront.castShadow = true;
  casterGrp.add(casterFront);

  const casterFrontCup = new THREE.Mesh(housingGeo, matteBlackMat);
  casterFrontCup.position.set(0, 0.19, 1.78);
  casterGrp.add(casterFrontCup);

  const casterBack = new THREE.Mesh(casterGeo, aluminumMat);
  casterBack.position.set(0, 0, -1.78);
  casterBack.castShadow = true;
  casterGrp.add(casterBack);

  const casterBackCup = new THREE.Mesh(housingGeo, matteBlackMat);
  casterBackCup.position.set(0, 0.19, -1.78);
  casterGrp.add(casterBackCup);
  tagInteractive(casterGrp, "caster_wheels");

  // 4. BATTERY PACK & WIRING HARNESS (between base and middle deck)
  const batteryGrp = registerPart("battery_pack", 1.05, 0.15);
  const batBoxGeo = trackGeo(new THREE.BoxGeometry(1.55, 0.44, 1.25));
  const batMesh = new THREE.Mesh(batBoxGeo, batteryWrapMat);
  batMesh.castShadow = true;
  batteryGrp.add(batMesh);

  // Cooling ribs along battery/motor driver module
  const batFinGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.38, 1.29));
  for (let i = -5; i <= 5; i++) {
    const fin = new THREE.Mesh(batFinGeo, heatsinkDarkMat);
    fin.position.set(i * 0.13, 0, 0);
    batteryGrp.add(fin);
  }

  // Curved jumper cables (red & yellow TubeGeometry)
  const redWireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.55, 0.06, 0.62),
    new THREE.Vector3(-0.85, 0.24, 0.92),
    new THREE.Vector3(-0.62, 0.48, 0.72),
  ]);
  const redWireGeo = trackGeo(new THREE.TubeGeometry(redWireCurve, 18, 0.032, 8, false));
  batteryGrp.add(new THREE.Mesh(redWireGeo, wireRedMat));

  const yellowWireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.65, 0.2, -0.35),
    new THREE.Vector3(1.02, 0.56, -0.25),
    new THREE.Vector3(0.75, 0.78, 0.05),
  ]);
  const yellowWireGeo = trackGeo(
    new THREE.TubeGeometry(yellowWireCurve, 18, 0.028, 8, false),
  );
  batteryGrp.add(new THREE.Mesh(yellowWireGeo, wireYellowMat));
  tagInteractive(batteryGrp, "battery_pack");

  // 5. BRASS HEX STANDOFFS (4 lower + 4 upper)
  const standoffsGrp = registerPart("brass_standoffs", 0, 0.4);
  const lowerStandoffGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.95, 6));
  const upperStandoffGeo = trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 0.92, 6));
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 6));

  [
    [-1.12, -1.02],
    [1.12, -1.02],
    [-1.12, 1.02],
    [1.12, 1.02],
  ].forEach(([sx, sz]) => {
    const low = new THREE.Mesh(lowerStandoffGeo, brassMat);
    low.position.set(sx, 1.18, sz);
    low.castShadow = true;
    standoffsGrp.add(low);

    const collar = new THREE.Mesh(collarGeo, brassMat);
    collar.position.set(sx, 0.74, sz);
    standoffsGrp.add(collar);
  });

  [
    [-0.95, -0.82],
    [0.95, -0.82],
    [-0.95, 0.82],
    [0.95, 0.82],
  ].forEach(([sx, sz]) => {
    const up = new THREE.Mesh(upperStandoffGeo, brassMat);
    up.position.set(sx, 2.15, sz);
    up.castShadow = true;
    standoffsGrp.add(up);
  });
  tagInteractive(standoffsGrp, "brass_standoffs");

  // 6. MIDDLE ELECTRONICS DECK & JETSON NANO CARRIER BOARD
  const jetsonGrp = registerPart("jetson_nano", 1.65, 0.75);
  const midDeckGeo = trackGeo(new THREE.BoxGeometry(2.72, 0.09, 2.48));
  const midDeck = new THREE.Mesh(midDeckGeo, deckDarkMat);
  midDeck.castShadow = true;
  midDeck.receiveShadow = true;
  jetsonGrp.add(midDeck);

  // Carrier PCB slab with procedural trace CanvasTexture
  const pcbGeo = trackGeo(new THREE.BoxGeometry(2.15, 0.06, 1.88));
  const pcbMesh = new THREE.Mesh(pcbGeo, pcbMat);
  pcbMesh.position.set(0, 0.075, 0);
  pcbMesh.castShadow = true;
  jetsonGrp.add(pcbMesh);

  // Instanced 40-pin GPIO Header (2x20 gold pins)
  const pinGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.14, 0.025));
  const gpioPins = new THREE.InstancedMesh(pinGeo, brassMat, 40);
  const dummy = new THREE.Object3D();
  let pinIdx = 0;
  for (let col = 0; col < 20; col++) {
    for (let row = 0; row < 2; row++) {
      dummy.position.set(-0.78 + col * 0.075, 0.17, -0.82 + row * 0.075);
      dummy.updateMatrix();
      gpioPins.setMatrixAt(pinIdx++, dummy.matrix);
    }
  }
  gpioPins.instanceMatrix.needsUpdate = true;
  gpioPins.computeBoundingSphere();
  jetsonGrp.add(gpioPins);

  // Stacked USB 3.0 metal cages + RJ45 Ethernet port on the side/rear
  const usbGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.28, 0.36));
  [-0.55, 0.05].forEach((uz) => {
    const usb = new THREE.Mesh(usbGeo, aluminumMat);
    usb.position.set(0.92, 0.22, uz);
    jetsonGrp.add(usb);
  });
  const ethMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.26, 0.38)),
    aluminumMat,
  );
  ethMesh.position.set(0.9, 0.21, 0.56);
  jetsonGrp.add(ethMesh);
  tagInteractive(jetsonGrp, "jetson_nano");

  // 7. STACKED ALUMINUM HEATSINK (6 cooling fins + retention bracket)
  const heatsinkGrp = registerPart("heatsink", 1.88, 1.25);
  const finLayerGeo = trackGeo(new THREE.BoxGeometry(1.18, 0.036, 1.05));
  for (let f = 0; f < 6; f++) {
    const fin = new THREE.Mesh(
      finLayerGeo,
      f % 2 === 0 ? heatsinkDarkMat : aluminumMat,
    );
    fin.position.y = f * 0.058;
    fin.castShadow = true;
    heatsinkGrp.add(fin);
  }
  const topCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.06, 0.76)),
    heatsinkDarkMat,
  );
  topCap.position.y = 0.36;
  heatsinkGrp.add(topCap);
  tagInteractive(heatsinkGrp, "heatsink");

  // 8. FRONT CSI CAMERA BRACKET, OPTICAL LENS & ARCHING RIBBON CABLE
  const cameraGrp = registerPart("csi_camera", 0.72, 0.55);
  // Green L-shaped vertical camera mount at front (+Z)
  const camFoot = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.74, 0.1, 0.42)),
    chassisMaterial,
  );
  camFoot.position.set(0, 0.05, 2.02);
  cameraGrp.add(camFoot);

  const camStand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 0.88, 0.12)),
    chassisMaterial,
  );
  camStand.position.set(0, 0.48, 2.15);
  camStand.castShadow = true;
  cameraGrp.add(camStand);

  // Camera PCB & barrel housing
  const camPcb = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.64, 0.52, 0.08)),
    matteBlackMat,
  );
  camPcb.position.set(0, 0.72, 2.25);
  cameraGrp.add(camPcb);

  const lensBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.24, 0.24, 24));
  lensBarrelGeo.rotateX(Math.PI / 2);
  const lensBarrel = new THREE.Mesh(lensBarrelGeo, matteBlackMat);
  lensBarrel.position.set(0, 0.72, 2.38);
  cameraGrp.add(lensBarrel);

  const lensRingGeo = trackGeo(new THREE.TorusGeometry(0.18, 0.025, 10, 24));
  const lensRing = new THREE.Mesh(lensRingGeo, blueRimMat);
  lensRing.position.set(0, 0.72, 2.49);
  cameraGrp.add(lensRing);

  const lensGlassGeo = trackGeo(new THREE.SphereGeometry(0.16, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5));
  lensGlassGeo.rotateX(Math.PI / 2);
  const lensGlass = new THREE.Mesh(lensGlassGeo, cameraGlassMat);
  lensGlass.position.set(0, 0.72, 2.45);
  cameraGrp.add(lensGlass);

  // Arching white/blue-tipped CSI Ribbon Cable (flat ribbon along CatmullRomCurve3)
  const ribbonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.94, 2.22),
    new THREE.Vector3(0, 1.56, 2.02),
    new THREE.Vector3(0, 1.72, 1.48),
    new THREE.Vector3(0, 1.15, 0.96),
  ]);
  const ribbonTubeGeo = trackGeo(new THREE.TubeGeometry(ribbonCurve, 28, 0.14, 4, false));
  // Flatten tube vertically along curve normal-ish by scaling X/Y? Better: build flat strip geometry along curve!
  ribbonTubeGeo.dispose();

  const ribbonPoints = ribbonCurve.getPoints(32);
  const ribbonWidth = 0.28;
  const ribbonPositions: number[] = [];
  const ribbonUvs: number[] = [];
  const ribbonIndices: number[] = [];
  for (let i = 0; i < ribbonPoints.length; i++) {
    const p = ribbonPoints[i];
    const u = i / (ribbonPoints.length - 1);
    ribbonPositions.push(p.x - ribbonWidth * 0.5, p.y, p.z);
    ribbonPositions.push(p.x + ribbonWidth * 0.5, p.y, p.z);
    ribbonUvs.push(u, 0, u, 1);
    if (i < ribbonPoints.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ribbonIndices.push(a, c, b, b, c, d);
    }
  }
  const ribbonGeo = trackGeo(new THREE.BufferGeometry());
  ribbonGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(ribbonPositions, 3),
  );
  ribbonGeo.setAttribute("uv", new THREE.Float32BufferAttribute(ribbonUvs, 2));
  ribbonGeo.setIndex(ribbonIndices);
  ribbonGeo.computeVertexNormals();
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.castShadow = true;
  cameraGrp.add(ribbonMesh);

  // Simulated Camera FOV cone (hidden in Model tab, visible in Drive tab)
  const fovConeGeo = trackGeo(new THREE.ConeGeometry(1.75, 4.4, 24, 1, true));
  fovConeGeo.translate(0, -2.2, 0);
  fovConeGeo.rotateX(-Math.PI / 2);
  const fovConeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const cameraConeMesh = new THREE.Mesh(fovConeGeo, fovConeMat);
  cameraConeMesh.position.set(0, 0.72, 2.52);
  cameraConeMesh.visible = false;
  cameraGrp.add(cameraConeMesh);
  tagInteractive(cameraGrp, "csi_camera");

  // 9. TOP DECK & RPLIDAR 360° SCANNER
  const rplidarGrp = registerPart("rplidar", 2.62, 1.9);
  const topDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.3, 0.08, 2.02)),
    deckDarkMat,
  );
  topDeck.castShadow = true;
  rplidarGrp.add(topDeck);

  // Lidar mounting cradle + 4 short posts
  const lidarCradle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.86, 0.9, 0.08, 28)),
    matteBlackMat,
  );
  lidarCradle.position.y = 0.22;
  rplidarGrp.add(lidarCradle);

  const legGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 10));
  [
    [-0.55, -0.55],
    [0.55, -0.55],
    [-0.55, 0.55],
    [0.55, 0.55],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, matteBlackMat);
    leg.position.set(lx, 0.11, lz);
    rplidarGrp.add(leg);
  });

  // Side belt-drive motor cylinder (matches screenshot)
  const lidarMotor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.26, 20)),
    aluminumMat,
  );
  lidarMotor.position.set(0.78, 0.16, 0);
  rplidarGrp.add(lidarMotor);

  // Rotating RPLIDAR Turret
  const lidarTurret = new THREE.Group();
  lidarTurret.position.set(0, 0.48, 0);
  const turretBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.76, 0.78, 0.42, 32)),
    matteBlackMat,
  );
  turretBody.castShadow = true;
  lidarTurret.add(turretBody);

  const turretTopRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.72, 0.025, 8, 32)),
    heatsinkDarkMat,
  );
  turretTopRing.rotation.x = Math.PI / 2;
  turretTopRing.position.y = 0.21;
  lidarTurret.add(turretTopRing);

  // Optical laser aperture window + crimson diode indicator
  const aperture = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.18, 0.12)),
    aluminumMat,
  );
  aperture.position.set(0, 0.02, 0.74);
  lidarTurret.add(aperture);

  const laserDotMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xff2a3c }),
  );
  const laserDot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.055, 10, 10)),
    laserDotMat,
  );
  laserDot.position.set(0, 0.02, 0.79);
  lidarTurret.add(laserDot);

  // Sweeping laser fan wedge (rotates with turret!)
  const beamGeo = trackGeo(new THREE.BufferGeometry());
  const beamVerts = new Float32Array([
    0, 0, 0.78,
    -0.55, 0, 7.5,
    0.55, 0, 7.5,
  ]);
  beamGeo.setAttribute("position", new THREE.BufferAttribute(beamVerts, 3));
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const lidarBeamMesh = new THREE.Mesh(beamGeo, beamMat);
  lidarBeamMesh.position.y = 0.02;
  lidarBeamMesh.visible = false;
  lidarTurret.add(lidarBeamMesh);

  rplidarGrp.add(lidarTurret);
  tagInteractive(rplidarGrp, "rplidar");

  // 10. DUAL ANGLED WI-FI ANTENNAS (tilted outward & backward)
  const antennasGrp = registerPart("wifi_antennas", 1.7, 1.45);
  const antStemGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.068, 1.95, 12));
  const antBaseGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 8));

  [-1, 1].forEach((side) => {
    const antPair = new THREE.Group();
    antPair.position.set(side * 1.15, 0, -1.05);
    antPair.rotation.z = -side * 0.24;
    antPair.rotation.x = -0.22;

    const smaBase = new THREE.Mesh(antBaseGeo, brassMat);
    antPair.add(smaBase);

    const antStem = new THREE.Mesh(antStemGeo, matteBlackMat);
    antStem.position.y = 1.0;
    antStem.castShadow = true;
    antPair.add(antStem);

    antennasGrp.add(antPair);
  });
  tagInteractive(antennasGrp, "wifi_antennas");

  // Store original emissive colors for clean hover/selection highlights
  materials.forEach((m) => {
    if ((m as THREE.MeshStandardMaterial).emissive) {
      originalEmissives.set(
        m,
        (m as THREE.MeshStandardMaterial).emissive.clone(),
      );
    }
  });

  // Track cloned highlight materials for selected parts
  let highlightedPart: JetBotPartId | null = null;
  const partMaterialClones = new Map<JetBotPartId, THREE.MeshStandardMaterial[]>();

  const setExplodeFactor = (factor: number) => {
    const clamped = Math.max(0, Math.min(1, factor));
    partGroups.forEach((grp) => {
      const baseY = grp.userData.baseY as number;
      const offsetY = grp.userData.explodeOffsetY as number;
      grp.position.y = baseY + offsetY * clamped;
    });
  };

  const setChassisFinish = (finish: ChassisFinish) => {
    const cfg = CHASSIS_FINISHES[finish];
    chassisMaterial.color.setHex(cfg.hex);
    chassisMaterial.roughness = cfg.roughness;
    chassisMaterial.metalness = cfg.metalness;
  };

  const setHighlightedPart = (partId: JetBotPartId | null) => {
    if (highlightedPart === partId) return;

    // Reset previous
    if (highlightedPart) {
      const prevGrp = partGroups.get(highlightedPart);
      prevGrp?.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (m && m.emissive) {
            m.emissive.setHex(0x000000);
            m.emissiveIntensity = 1;
          }
        }
      });
    }

    highlightedPart = partId;
    if (partId) {
      const nextGrp = partGroups.get(partId);
      nextGrp?.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (m && m.emissive) {
            m.emissive.setHex(0x0c5f3f);
            m.emissiveIntensity = 0.85;
          }
        }
      });
    }
  };

  const setSensorOverlaysVisible = (
    lidarVisible: boolean,
    cameraConeVisible: boolean,
  ) => {
    lidarBeamMesh.visible = lidarVisible;
    cameraConeMesh.visible = cameraConeVisible;
  };

  const dispose = () => {
    partMaterialClones.clear();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    leftWheel,
    rightWheel,
    casterFront,
    casterBack,
    lidarTurret,
    lidarBeamMesh,
    cameraConeMesh,
    chassisMaterial,
    partGroups,
    interactiveMeshes,
    setExplodeFactor,
    setChassisFinish,
    setHighlightedPart,
    setSensorOverlaysVisible,
    dispose,
  };
}
