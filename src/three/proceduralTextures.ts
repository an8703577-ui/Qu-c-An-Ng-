import * as THREE from "three";

export interface ProceduralTextureSet {
  jetsonPcbColor: THREE.CanvasTexture;
  jetsonPcbBump: THREE.CanvasTexture;
  chassisRoughness: THREE.CanvasTexture;
  tireBump: THREE.CanvasTexture;
  arenaFloorColor: THREE.CanvasTexture;
  gazeboFloorColor: THREE.CanvasTexture;
  hazardStripeColor: THREE.CanvasTexture;
  containerWallColor: THREE.CanvasTexture;
  aluminumRailColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  ribbonColor: THREE.CanvasTexture;
  racetrackAsphaltColor: THREE.CanvasTexture;
  racetrackCurbColor: THREE.CanvasTexture;
  racetrackGrassColor: THREE.CanvasTexture;
  checkeredFinishColor: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(
  maxAnisotropy: number,
): ProceduralTextureSet {
  const textures: THREE.Texture[] = [];
  const register = <T extends THREE.Texture>(tex: T, srgb: boolean): T => {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // 1. Jetson Nano Copper/Fiberglass PCB Color & Bump
  const pcbCanvas = document.createElement("canvas");
  pcbCanvas.width = 512;
  pcbCanvas.height = 512;
  const pctx = pcbCanvas.getContext("2d")!;

  pctx.fillStyle = "#5c3420";
  pctx.fillRect(0, 0, 512, 512);

  pctx.strokeStyle = "rgba(255, 196, 140, 0.08)";
  pctx.lineWidth = 1;
  for (let i = 0; i < 512; i += 8) {
    pctx.beginPath();
    pctx.moveTo(i, 0);
    pctx.lineTo(i, 512);
    pctx.stroke();
    pctx.beginPath();
    pctx.moveTo(0, i);
    pctx.lineTo(512, i);
    pctx.stroke();
  }

  pctx.strokeStyle = "#d98a4e";
  pctx.lineWidth = 2.5;
  for (let row = 0; row < 14; row++) {
    const y = 44 + row * 31;
    pctx.beginPath();
    pctx.moveTo(32, y);
    pctx.lineTo(140 + (row % 3) * 35, y);
    pctx.lineTo(190 + (row % 3) * 35, y + 18);
    pctx.lineTo(476, y + 18);
    pctx.stroke();
  }

  pctx.fillStyle = "#e8c468";
  for (let i = 0; i < 20; i++) {
    pctx.beginPath();
    pctx.arc(46 + i * 22, 28, 4.5, 0, Math.PI * 2);
    pctx.fill();
    pctx.beginPath();
    pctx.arc(46 + i * 22, 484, 4.5, 0, Math.PI * 2);
    pctx.fill();
  }

  pctx.fillStyle = "#161a1d";
  pctx.fillRect(145, 145, 220, 220);
  pctx.strokeStyle = "rgba(255,255,255,0.45)";
  pctx.lineWidth = 2;
  pctx.strokeRect(24, 24, 464, 464);

  pctx.fillStyle = "#e2e8f0";
  pctx.font = "bold 20px monospace";
  pctx.fillText("JETSON NANO B01", 160, 425);
  pctx.font = "bold 14px monospace";
  pctx.fillText("CSI-0", 412, 460);
  pctx.fillText("J41 GPIO-40", 38, 62);

  const jetsonPcbColor = register(new THREE.CanvasTexture(pcbCanvas), true);

  const pcbBumpCanvas = document.createElement("canvas");
  pcbBumpCanvas.width = 512;
  pcbBumpCanvas.height = 512;
  const pbctx = pcbBumpCanvas.getContext("2d")!;
  pbctx.fillStyle = "#606060";
  pbctx.fillRect(0, 0, 512, 512);
  pbctx.strokeStyle = "#c8c8c8";
  pbctx.lineWidth = 3;
  for (let row = 0; row < 14; row++) {
    const y = 44 + row * 31;
    pbctx.beginPath();
    pbctx.moveTo(32, y);
    pbctx.lineTo(140 + (row % 3) * 35, y);
    pbctx.lineTo(190 + (row % 3) * 35, y + 18);
    pbctx.lineTo(476, y + 18);
    pbctx.stroke();
  }
  const jetsonPcbBump = register(new THREE.CanvasTexture(pcbBumpCanvas), false);

  // 2. Brushed Anodized Chassis Roughness Map
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext("2d")!;
  rctx.fillStyle = "#909090";
  rctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade =
      128 + Math.floor(Math.sin(y * 0.45) * 20 + (Math.random() - 0.5) * 16);
    rctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    rctx.fillRect(0, y, 256, 1);
  }
  const chassisRoughness = register(
    new THREE.CanvasTexture(roughCanvas),
    false,
  );
  chassisRoughness.wrapS = THREE.RepeatWrapping;
  chassisRoughness.wrapT = THREE.RepeatWrapping;
  chassisRoughness.repeat.set(3, 3);

  // 3. Rubber Tire Tread Bump Map
  const tireCanvas = document.createElement("canvas");
  tireCanvas.width = 256;
  tireCanvas.height = 256;
  const tctx = tireCanvas.getContext("2d")!;
  tctx.fillStyle = "#222222";
  tctx.fillRect(0, 0, 256, 256);
  tctx.fillStyle = "#e0e0e0";
  for (let y = 0; y < 256; y += 32) {
    tctx.fillRect(14, y + 4, 96, 18);
    tctx.fillRect(146, y + 16, 96, 18);
  }
  const tireBump = register(new THREE.CanvasTexture(tireCanvas), false);
  tireBump.wrapS = THREE.RepeatWrapping;
  tireBump.wrapT = THREE.RepeatWrapping;
  tireBump.repeat.set(1, 6);

  // 4. Cyber Arena Neon Grid Floor Texture
  const floorCanvas = document.createElement("canvas");
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fctx = floorCanvas.getContext("2d")!;
  fctx.fillStyle = "#160708";
  fctx.fillRect(0, 0, 512, 512);

  fctx.strokeStyle = "rgba(180, 42, 42, 0.28)";
  fctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    fctx.beginPath();
    fctx.moveTo(i, 0);
    fctx.lineTo(i, 512);
    fctx.stroke();
    fctx.beginPath();
    fctx.moveTo(0, i);
    fctx.lineTo(512, i);
    fctx.stroke();
  }

  fctx.strokeStyle = "rgba(16, 230, 128, 0.72)";
  fctx.lineWidth = 4;
  fctx.strokeRect(0, 0, 512, 512);

  fctx.fillStyle = "rgba(34, 255, 160, 0.85)";
  fctx.fillRect(0, 0, 10, 10);

  const arenaFloorColor = register(new THREE.CanvasTexture(floorCanvas), true);
  arenaFloorColor.wrapS = THREE.RepeatWrapping;
  arenaFloorColor.wrapT = THREE.RepeatWrapping;
  arenaFloorColor.repeat.set(36, 36);

  // 5. Green Lab Tiled Floor Texture (nền màu xanh lá)
  const gzCanvas = document.createElement("canvas");
  gzCanvas.width = 512;
  gzCanvas.height = 512;
  const gctx = gzCanvas.getContext("2d")!;
  gctx.fillStyle = "#2f7d4e";
  gctx.fillRect(0, 0, 512, 512);

  // Subtle green tile matte variation
  for (let i = 0; i < 2200; i++) {
    const nx = Math.random() * 512;
    const ny = Math.random() * 512;
    gctx.fillStyle =
      Math.random() > 0.5
        ? "rgba(255,255,255,0.035)"
        : "rgba(10, 45, 24, 0.06)";
    gctx.fillRect(nx, ny, 3, 3);
  }

  // Crisp darker green tile seams (2x2 tiles per repeat)
  gctx.strokeStyle = "#1f5a36";
  gctx.lineWidth = 4;
  gctx.strokeRect(0, 0, 512, 512);
  gctx.beginPath();
  gctx.moveTo(256, 0);
  gctx.lineTo(256, 512);
  gctx.moveTo(0, 256);
  gctx.lineTo(512, 256);
  gctx.stroke();

  // Subtle lighter inner edge highlight on tiles
  gctx.strokeStyle = "rgba(167, 243, 208, 0.14)";
  gctx.lineWidth = 2;
  gctx.strokeRect(4, 4, 248, 248);
  gctx.strokeRect(260, 4, 248, 248);
  gctx.strokeRect(4, 260, 248, 248);
  gctx.strokeRect(260, 260, 248, 248);

  const gazeboFloorColor = register(new THREE.CanvasTexture(gzCanvas), true);
  gazeboFloorColor.wrapS = THREE.RepeatWrapping;
  gazeboFloorColor.wrapT = THREE.RepeatWrapping;
  gazeboFloorColor.repeat.set(11, 11);

  // 6. Yellow/Black Safety Hazard Stripe Texture (for Industrial Barriers)
  const hazCanvas = document.createElement("canvas");
  hazCanvas.width = 256;
  hazCanvas.height = 128;
  const hctx = hazCanvas.getContext("2d")!;
  hctx.fillStyle = "#f59e0b";
  hctx.fillRect(0, 0, 256, 128);
  hctx.fillStyle = "#1e293b";
  for (let x = -128; x < 384; x += 48) {
    hctx.beginPath();
    hctx.moveTo(x, 128);
    hctx.lineTo(x + 24, 128);
    hctx.lineTo(x + 88, 0);
    hctx.lineTo(x + 64, 0);
    hctx.closePath();
    hctx.fill();
  }
  const hazardStripeColor = register(new THREE.CanvasTexture(hazCanvas), true);
  hazardStripeColor.wrapS = THREE.RepeatWrapping;
  hazardStripeColor.wrapT = THREE.RepeatWrapping;
  hazardStripeColor.repeat.set(2, 1);

  // 7. Corrugated Industrial Container / Cabinet Texture
  const contCanvas = document.createElement("canvas");
  contCanvas.width = 256;
  contCanvas.height = 256;
  const cctx = contCanvas.getContext("2d")!;
  cctx.fillStyle = "#334155";
  cctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 24) {
    cctx.fillStyle = "#475569";
    cctx.fillRect(x, 12, 12, 232);
    cctx.fillStyle = "#1e293b";
    cctx.fillRect(x + 12, 12, 12, 232);
  }
  cctx.strokeStyle = "#64748b";
  cctx.lineWidth = 10;
  cctx.strokeRect(5, 5, 246, 246);
  const containerWallColor = register(new THREE.CanvasTexture(contCanvas), true);

  // 8. T-Slot Aluminum Extrusion Rail Texture
  const aluCanvas = document.createElement("canvas");
  aluCanvas.width = 256;
  aluCanvas.height = 128;
  const actx = aluCanvas.getContext("2d")!;
  actx.fillStyle = "#cbd5e1";
  actx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 12) {
    actx.fillStyle = "#94a3b8";
    actx.fillRect(x, 0, 3, 128);
    actx.fillStyle = "#e2e8f0";
    actx.fillRect(x + 3, 0, 2, 128);
  }
  actx.fillStyle = "#475569";
  actx.fillRect(0, 56, 256, 16);
  const aluminumRailColor = register(new THREE.CanvasTexture(aluCanvas), true);
  aluminumRailColor.wrapS = THREE.RepeatWrapping;
  aluminumRailColor.wrapT = THREE.RepeatWrapping;
  aluminumRailColor.repeat.set(16, 1);

  // 9. Soft Radial Contact Shadow
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sctx = shadowCanvas.getContext("2d")!;
  const grad = sctx.createRadialGradient(128, 128, 18, 128, 128, 122);
  grad.addColorStop(0, "rgba(0, 0, 0, 0.72)");
  grad.addColorStop(0.55, "rgba(0, 0, 0, 0.34)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0.0)");
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 256, 256);
  const contactShadow = register(new THREE.CanvasTexture(shadowCanvas), true);

  // 10. CSI Ribbon Cable White + Blue End Tabs
  const ribCanvas = document.createElement("canvas");
  ribCanvas.width = 256;
  ribCanvas.height = 64;
  const ribCtx = ribCanvas.getContext("2d")!;
  ribCtx.fillStyle = "#f1f5f9";
  ribCtx.fillRect(0, 0, 256, 64);
  ribCtx.fillStyle = "#0ea5e9";
  ribCtx.fillRect(0, 0, 32, 64);
  ribCtx.fillRect(224, 0, 32, 64);
  ribCtx.strokeStyle = "rgba(148, 163, 184, 0.45)";
  ribCtx.lineWidth = 1;
  for (let y = 6; y < 64; y += 4) {
    ribCtx.beginPath();
    ribCtx.moveTo(0, y);
    ribCtx.lineTo(256, y);
    ribCtx.stroke();
  }
  const ribbonColor = register(new THREE.CanvasTexture(ribCanvas), true);

  // 11. Race Track Asphalt Roadway (u = along track, v = across road width 0..1)
  const aspCanvas = document.createElement("canvas");
  aspCanvas.width = 256;
  aspCanvas.height = 512;
  const actx2 = aspCanvas.getContext("2d")!;
  actx2.fillStyle = "#262b33";
  actx2.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 4200; i++) {
    const ax = Math.random() * 256;
    const ay = Math.random() * 512;
    actx2.fillStyle =
      Math.random() > 0.5
        ? "rgba(255,255,255,0.045)"
        : "rgba(10, 12, 16, 0.16)";
    actx2.fillRect(ax, ay, 2, 2);
  }
  // Crisp white outer road edge markings
  actx2.fillStyle = "#f1f5f9";
  actx2.fillRect(0, 14, 256, 12);
  actx2.fillRect(0, 486, 256, 12);
  // Subtle racing groove tire dark bands
  actx2.fillStyle = "rgba(12, 14, 18, 0.22)";
  actx2.fillRect(0, 130, 256, 70);
  actx2.fillRect(0, 312, 256, 70);
  // Dashed amber/white center divider
  actx2.fillStyle = "#fbbf24";
  actx2.fillRect(16, 251, 96, 10);
  actx2.fillRect(144, 251, 96, 10);

  const racetrackAsphaltColor = register(
    new THREE.CanvasTexture(aspCanvas),
    true,
  );
  racetrackAsphaltColor.wrapS = THREE.RepeatWrapping;
  racetrackAsphaltColor.wrapT = THREE.ClampToEdgeWrapping;

  // 12. FIA Red-White Racing Curb Texture
  const curbCanvas = document.createElement("canvas");
  curbCanvas.width = 256;
  curbCanvas.height = 64;
  const crctx = curbCanvas.getContext("2d")!;
  crctx.fillStyle = "#dc2626";
  crctx.fillRect(0, 0, 128, 64);
  crctx.fillStyle = "#f8fafc";
  crctx.fillRect(128, 0, 128, 64);
  crctx.fillStyle = "rgba(15, 23, 42, 0.15)";
  crctx.fillRect(0, 0, 256, 8);

  const racetrackCurbColor = register(
    new THREE.CanvasTexture(curbCanvas),
    true,
  );
  racetrackCurbColor.wrapS = THREE.RepeatWrapping;
  racetrackCurbColor.wrapT = THREE.ClampToEdgeWrapping;

  // 13. Trackside Mowed Grass Turf Texture
  const grassCanvas = document.createElement("canvas");
  grassCanvas.width = 512;
  grassCanvas.height = 512;
  const grctx = grassCanvas.getContext("2d")!;
  grctx.fillStyle = "#2d6f42";
  grctx.fillRect(0, 0, 512, 512);
  grctx.fillStyle = "#347d4b";
  grctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 3200; i++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    grctx.fillStyle =
      Math.random() > 0.5
        ? "rgba(167, 243, 208, 0.05)"
        : "rgba(12, 42, 22, 0.09)";
    grctx.fillRect(gx, gy, 3, 3);
  }
  const racetrackGrassColor = register(
    new THREE.CanvasTexture(grassCanvas),
    true,
  );
  racetrackGrassColor.wrapS = THREE.RepeatWrapping;
  racetrackGrassColor.wrapT = THREE.RepeatWrapping;
  racetrackGrassColor.repeat.set(22, 22);

  // 14. Checkered Start/Finish Strip Texture
  const chkCanvas = document.createElement("canvas");
  chkCanvas.width = 256;
  chkCanvas.height = 128;
  const ckctx = chkCanvas.getContext("2d")!;
  const cell = 32;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const dark = ((x / cell) + (y / cell)) % 2 === 0;
      ckctx.fillStyle = dark ? "#0f172a" : "#f8fafc";
      ckctx.fillRect(x, y, cell, cell);
    }
  }
  const checkeredFinishColor = register(
    new THREE.CanvasTexture(chkCanvas),
    true,
  );
  checkeredFinishColor.wrapS = THREE.RepeatWrapping;
  checkeredFinishColor.wrapT = THREE.RepeatWrapping;
  checkeredFinishColor.repeat.set(3, 1);

  return {
    jetsonPcbColor,
    jetsonPcbBump,
    chassisRoughness,
    tireBump,
    arenaFloorColor,
    gazeboFloorColor,
    hazardStripeColor,
    containerWallColor,
    aluminumRailColor,
    contactShadow,
    ribbonColor,
    racetrackAsphaltColor,
    racetrackCurbColor,
    racetrackGrassColor,
    checkeredFinishColor,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
