export type AppTab = "model" | "drive" | "parts";

export type GamePhase = "title" | "playing" | "paused" | "victory" | "gameover";

export type ChassisFinish = "emerald" | "obsidian" | "cobalt" | "titanium";

export type CameraPreset = "perspective" | "front" | "top" | "lidar" | "chase";

export type ArenaTheme = "gazebo" | "cyber";

export type ArenaMap = "circuit" | "track";

export type DriveCameraMode = "free" | "chase" | "top";

export type JetBotPartId =
  | "base_chassis"
  | "drive_wheels"
  | "caster_wheels"
  | "battery_pack"
  | "brass_standoffs"
  | "jetson_nano"
  | "heatsink"
  | "csi_camera"
  | "rplidar"
  | "wifi_antennas";

export interface JetBotPartInfo {
  id: JetBotPartId;
  nameVi: string;
  shortLabel: string;
  category: string;
  materialNote: string;
  specs: Array<{ label: string; value: string }>;
  descriptionVi: string;
  explodeOffsetY: number;
  focusTarget: [number, number, number];
  focusCameraOffset: [number, number, number];
}

export interface TelemetrySnapshot {
  speed: number;
  leftWheelRpm: number;
  rightWheelRpm: number;
  headingDeg: number;
  batteryPct: number;
  hullIntegrity: number;
  lidarMinDist: number;
  lidarRays: number[];
  score: number;
  combo: number;
  stage: number;
  stationsCompleted: number;
  stationsTotal: number;
  elapsedSec: number;
  autopilotActive: boolean;
  yieldingObstacle?: boolean;
  pulseCooldownPct: number;
  posX: number;
  posZ: number;
  stationCoords: Array<{ x: number; z: number }>;
}
