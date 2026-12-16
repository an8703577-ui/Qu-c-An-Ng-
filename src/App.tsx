import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Box,
  Brain,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flag,
  Gamepad2,
  ListChecks,
  MapPin,
  Pause,
  Play,
  Radar,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { jetbotAudio } from "./audio/jetbotAudio";
import { AiEngineerDrawer } from "./components/AiEngineerDrawer";
import {
  JetBotCanvas,
  type JetBotControllerBridge,
} from "./components/JetBotCanvas";
import { LidarRadarWidget } from "./components/LidarRadarWidget";
import { PartsCatalogModal } from "./components/PartsCatalogModal";
import {
  CAMERA_PRESETS,
  CHASSIS_FINISHES,
  JETBOT_PART_MAP,
} from "./data/jetbotParts";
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
} from "./types/jetbot";

const DEFAULT_CIRCUIT_STATIONS: Array<{ x: number; z: number }> = [
  { x: 0, z: -21 },
  { x: 23, z: 0 },
  { x: 0, z: 21 },
  { x: -23, z: 0 },
];

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  speed: 0,
  leftWheelRpm: 0,
  rightWheelRpm: 0,
  headingDeg: 0,
  batteryPct: 100,
  hullIntegrity: 100,
  lidarMinDist: 26,
  lidarRays: new Array<number>(72).fill(26),
  score: 0,
  combo: 0,
  stage: 1,
  stationsCompleted: 0,
  stationsTotal: 4,
  elapsedSec: 0,
  autopilotActive: false,
  pulseCooldownPct: 1,
  posX: 0,
  posZ: 0,
  stationCoords: DEFAULT_CIRCUIT_STATIONS,
};

export default function App() {
  const [tab, setTab] = useState<AppTab>("model");
  const [gamePhase, setGamePhase] = useState<GamePhase>("title");
  const [stage, setStage] = useState<number>(1);
  const [arenaMap, setArenaMap] = useState<ArenaMap>("circuit");
  const [arenaTheme, setArenaTheme] = useState<ArenaTheme>("gazebo");
  const [driveCameraMode, setDriveCameraMode] =
    useState<DriveCameraMode>("free");
  const [explodeTarget, setExplodeTarget] = useState<number>(0);
  const [chassisFinish, setChassisFinish] = useState<ChassisFinish>("emerald");
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [autopilotActive, setAutopilotActive] = useState<boolean>(false);
  const [placingStation, setPlacingStation] = useState<boolean>(false);
  const [selectedStationIndex, setSelectedStationIndex] = useState<number>(0);
  const [stationCoords, setStationCoords] = useState<
    Array<{ x: number; z: number }>
  >(DEFAULT_CIRCUIT_STATIONS);
  const [selectedPartId, setSelectedPartId] = useState<JetBotPartId | null>(
    null,
  );
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [telemetry, setTelemetry] =
    useState<TelemetrySnapshot>(INITIAL_TELEMETRY);

  const bridgeRef = useRef<JetBotControllerBridge | null>(null);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    jetbotAudio.setMuted(next);
    if (!next) jetbotAudio.playUiClick();
  };

  const startDriveMission = useCallback(
    (targetMap?: ArenaMap) => {
      jetbotAudio.playUiClick();
      const mapToUse = targetMap ?? arenaMap;
      if (targetMap) {
        setArenaMap(targetMap);
      }
      setStage(1);
      setSelectedPartId(null);
      setAutopilotActive(false);
      setPlacingStation(false);
      setTab("drive");
      setGamePhase("playing");
      setTimeout(() => {
        bridgeRef.current?.resetMission(1, mapToUse);
      }, 30);
    },
    [arenaMap],
  );

  const enterModelInspection = useCallback(() => {
    jetbotAudio.playUiClick();
    setAutopilotActive(false);
    setTab("model");
    setGamePhase("playing");
  }, []);

  const handleTabChange = (nextTab: AppTab) => {
    jetbotAudio.playUiClick();
    if (nextTab === "drive") {
      if (gamePhase === "title") {
        startDriveMission();
      } else {
        setStage(1);
        setAutopilotActive(false);
        setPlacingStation(false);
        setTab("drive");
        setGamePhase("playing");
        setTimeout(() => {
          bridgeRef.current?.resetMission(1, arenaMap);
        }, 30);
      }
      return;
    }

    if (nextTab === "parts") {
      setTab("parts");
      return;
    }

    setAutopilotActive(false);
    setTab("model");
    if (gamePhase === "title") {
      setGamePhase("playing");
    }
  };

  const handleArenaMapSwitch = (nextMap: ArenaMap) => {
    if (nextMap === arenaMap) return;
    jetbotAudio.playUiClick();
    setStage(1);
    setAutopilotActive(false);
    setPlacingStation(false);
    setArenaMap(nextMap);
    setTimeout(() => {
      bridgeRef.current?.resetMission(1, nextMap);
    }, 30);
  };

  const handleArenaThemeSwitch = (nextTheme: ArenaTheme) => {
    if (nextTheme === arenaTheme) return;
    jetbotAudio.playUiClick();
    setAutopilotActive(false);
    setArenaTheme(nextTheme);
    setTimeout(() => {
      bridgeRef.current?.resetMission(stage, arenaMap);
    }, 30);
  };

  const handleTrackStageSelect = (nextStage: number) => {
    const clampedStage = Math.max(1, nextStage);
    jetbotAudio.playUiClick();
    setStage(clampedStage);
    setTimeout(() => {
      bridgeRef.current?.resetMission(clampedStage, "track");
    }, 20);
  };

  const handleSelectPart = useCallback((partId: JetBotPartId | null) => {
    setSelectedPartId(partId);
  }, []);

  const handleInspectPartFromCatalog = (partId: JetBotPartId) => {
    jetbotAudio.playUiClick();
    setSelectedPartId(partId);
    setAutoRotate(false);
    setTab("model");
    if (gamePhase === "title") setGamePhase("playing");
    setTimeout(() => {
      bridgeRef.current?.focusPart(partId);
    }, 30);
  };

  const handleStationPositionFromCanvas = useCallback(
    (x: number, z: number, index: number) => {
      setStationCoords((prev) =>
        prev.map((coord, i) => (i === index ? { x, z } : coord)),
      );
      setPlacingStation(false);
    },
    [],
  );

  const handleUpdateStationCoords = (nextX: number, nextZ: number) => {
    const clamped = bridgeRef.current?.setStationPosition(
      nextX,
      nextZ,
      selectedStationIndex,
    );
    const rx = Math.round(clamped ? clamped.x : nextX);
    const rz = Math.round(clamped ? clamped.z : nextZ);
    setStationCoords((prev) =>
      prev.map((coord, i) =>
        i === selectedStationIndex ? { x: rx, z: rz } : coord,
      ),
    );
  };

  const handleAdjustHeading = (nextDeg: number) => {
    const normalized = ((Math.round(nextDeg) % 360) + 360) % 360;
    bridgeRef.current?.setBotHeading(normalized);
    setTelemetry((prev) => ({ ...prev, headingDeg: normalized }));
  };

  const handleTogglePause = useCallback(() => {
    setGamePhase((prev) => {
      if (prev === "playing") return "paused";
      if (prev === "paused") return "playing";
      return prev;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if (e.code === "KeyH" && gamePhase !== "title") {
        setZenMode((prev) => !prev);
      } else if (e.code === "KeyE" && tab === "model" && gamePhase !== "title") {
        setExplodeTarget((prev) => (prev > 0.1 ? 0 : 0.85));
      } else if (e.code === "Enter" && gamePhase === "title") {
        startDriveMission();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gamePhase, tab, startDriveMission]);

  const selectedPart = selectedPartId ? JETBOT_PART_MAP[selectedPartId] : null;
  const isTitleScreen = gamePhase === "title" && tab === "model";
  const activeStationCoord =
    stationCoords[selectedStationIndex] ?? stationCoords[0];
  const distanceToFinishM = Math.max(0, Math.round(telemetry.posZ + 124));

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0e0708] select-none">
      {/* Isolated Full-Bleed 3D WebGL Viewport */}
      <JetBotCanvas
        tab={tab === "parts" ? "model" : tab}
        gamePhase={gamePhase}
        stage={stage}
        arenaMap={arenaMap}
        arenaTheme={arenaTheme}
        driveCameraMode={driveCameraMode}
        explodeTarget={explodeTarget}
        chassisFinish={chassisFinish}
        autoRotate={autoRotate}
        autopilotActive={autopilotActive}
        placingStation={arenaMap === "circuit" && placingStation}
        selectedStationIndex={selectedStationIndex}
        selectedPartId={selectedPartId}
        onSelectPart={handleSelectPart}
        onTelemetryUpdate={setTelemetry}
        onStationPositionChange={handleStationPositionFromCanvas}
        onStageChange={setStage}
        onTogglePause={handleTogglePause}
        bridgeRef={bridgeRef}
      />

      {/* TITLE SCREEN OVERLAY */}
      {isTitleScreen && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-6 sm:p-10">
          <div className="pointer-events-auto max-w-xl">
            <div className="flex items-center gap-3.5">
              <svg
                width="44"
                height="44"
                viewBox="0 0 44 44"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <circle
                  cx="22"
                  cy="22"
                  r="19"
                  stroke="#10b981"
                  strokeWidth="1.75"
                  fill="#0b1312"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="8"
                  stroke="#38bdf8"
                  strokeWidth="1.5"
                />
                <line
                  x1="22"
                  y1="3"
                  x2="22"
                  y2="14"
                  stroke="#10b981"
                  strokeWidth="1.75"
                />
                <rect x="4" y="16" width="4" height="12" rx="1.5" fill="#10b981" />
                <rect x="36" y="16" width="4" height="12" rx="1.5" fill="#10b981" />
              </svg>
              <div>
                <p className="text-xs font-medium text-emerald-400 tracking-wide">
                  NVIDIA Jetson Nano · RPLIDAR 360°
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight text-balance">
                  Mô Hình 3D Robot JetBot
                </h1>
              </div>
            </div>

            <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed max-w-md">
              Khám phá cấu trúc cơ điện tử đa tầng 3D hoặc điều khiển JetBot qua
              2 bản đồ: Map Vòng đua với 4 trạm hoàn thành trong phòng Lab và
              Map Đường đua vượt chướng ngại vật theo từng màn về đích.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => startDriveMission("circuit")}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm shadow-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Map Vòng đua</span>
              </button>

              <button
                type="button"
                onClick={() => startDriveMission("track")}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-medium text-sm shadow-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Flag className="w-4 h-4" />
                <span>Map Đường đua</span>
              </button>

              <button
                type="button"
                onClick={enterModelInspection}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#111820]/90 hover:bg-[#19232f] border border-white/15 text-slate-100 font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Box className="w-4 h-4 text-emerald-400" />
                <span>Xem mô hình 3D</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <p className="text-xs text-slate-400">
              WASD / Mũi tên: Lái · Chuột (Kéo trái: Xoay · Kéo phải: Di chuyển
              góc nhìn · Lăn: Zoom) · C: Định tâm · Space: Xung Lidar
            </p>
          </div>
        </div>
      )}

      {/* ACTIVE HUD TOP BAR */}
      {!isTitleScreen && (
        <header className="pointer-events-none absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-3 px-3 sm:px-5 pt-2.5">
          {/* Top-Left: Brand / Live Telemetry */}
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl bg-[#0b1015]/92 border border-white/15 px-3 py-1.5 shadow-md">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <circle
                cx="12"
                cy="12"
                r="9.5"
                stroke="#10b981"
                strokeWidth="1.6"
              />
              <circle cx="12" cy="12" r="3.5" fill="#38bdf8" />
            </svg>
            {tab === "drive" ? (
              <div className="flex items-center gap-2 text-[11px] text-slate-200 font-mono-tabular whitespace-nowrap">
                <span className="font-semibold text-sky-300">
                  {arenaMap === "track" ? "Đường đua" : "Vòng đua"}
                </span>
                <span className="text-slate-500">·</span>
                {arenaMap === "track" ? (
                  <>
                    <span className="font-semibold text-emerald-400">
                      Màn {telemetry.stage}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span>{telemetry.score} điểm</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-amber-300">
                      Còn {distanceToFinishM}m
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-emerald-400">
                      Trạm {telemetry.stationsCompleted}/{telemetry.stationsTotal}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span>{telemetry.score} điểm</span>
                  </>
                )}
                <span className="text-slate-500">·</span>
                <span
                  className={
                    autopilotActive
                      ? telemetry.yieldingObstacle
                        ? "text-amber-300"
                        : "text-emerald-300"
                      : "text-amber-300"
                  }
                >
                  {autopilotActive
                    ? telemetry.yieldingObstacle
                      ? "Chờ vật cản qua"
                      : "Đang tự chạy"
                    : "Đang dừng"}
                </span>
              </div>
            ) : (
              <span className="font-display text-xs sm:text-sm font-semibold text-white whitespace-nowrap">
                Robot JetBot 3D
              </span>
            )}
          </div>

          {/* Top-Center: 3-Tab Mode Switcher */}
          <nav
            aria-label="Chế độ hiển thị"
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-xl bg-[#0b1015]/92 border border-white/15 shadow-lg"
          >
            <button
              type="button"
              onClick={() => handleTabChange("model")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "model"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:text-white hover:bg-white/8"
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>Mô hình 3D</span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("drive")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "drive"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:text-white hover:bg-white/8"
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>Lái xe &amp; Cảm biến</span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("parts")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "parts"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:text-white hover:bg-white/8"
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Bảng linh kiện</span>
            </button>
          </nav>

          {/* Top-Right: Auto-Run Toggle (in Drive), Mute & AI Engineer Assistant */}
          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
            {tab === "drive" && (
              <div
                role="group"
                aria-label="Điều khiển tự chạy JetBot"
                className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[#0b1015]/92 border border-white/15 shadow-md"
              >
                <span className="hidden md:inline-flex items-center gap-1 pl-2 pr-0.5 text-[11px] font-medium text-slate-300 whitespace-nowrap">
                  <Bot className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Tự chạy:</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!autopilotActive) {
                      jetbotAudio.playUiClick();
                      setAutopilotActive(true);
                    }
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autopilotActive
                      ? "bg-emerald-600 text-white"
                      : "text-slate-300 hover:text-white hover:bg-white/8"
                  }`}
                >
                  Mở
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (autopilotActive) {
                      jetbotAudio.playUiClick();
                      setAutopilotActive(false);
                    }
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !autopilotActive
                      ? "bg-rose-600 text-white"
                      : "text-slate-300 hover:text-white hover:bg-white/8"
                  }`}
                >
                  Tắt
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleToggleMute}
              className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#0b1015]/92 border border-white/15 text-slate-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer shadow-md"
              aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
              title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                jetbotAudio.playUiClick();
                setAiOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0b1015]/92 hover:bg-[#131b24] border border-emerald-500/45 text-[11px] font-medium text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-md"
            >
              <Brain className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Trợ lý AI</span>
            </button>
          </div>
        </header>
      )}

      {/* TOP-RIGHT POLAR LIDAR RADAR IN DRIVE MODE */}
      {!isTitleScreen && tab === "drive" && !zenMode && (
        <div className="pointer-events-none absolute top-14 right-3 sm:right-5 z-10">
          <LidarRadarWidget
            rays={telemetry.lidarRays}
            minDist={telemetry.lidarMinDist}
            headingDeg={telemetry.headingDeg}
          />
        </div>
      )}

      {/* SELECTED PART INSPECTOR CARD */}
      {!isTitleScreen && tab === "model" && selectedPart && !zenMode && (
        <div className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2 z-20 w-[min(620px,92vw)] rounded-xl bg-[#0c1117]/94 border border-emerald-500/40 px-4 py-3 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] text-emerald-400">
                <span>{selectedPart.category}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400">
                  {selectedPart.materialNote}
                </span>
              </div>
              <h3 className="font-display text-sm sm:text-base font-semibold text-white mt-0.5">
                {selectedPart.nameVi}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPartId(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Đóng thông tin linh kiện"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-1 text-xs text-slate-300 leading-relaxed">
            {selectedPart.descriptionVi}
          </p>

          <div className="mt-2.5 pt-2 border-t border-white/10 grid grid-cols-3 gap-2">
            {selectedPart.specs.map((spec) => (
              <div key={spec.label}>
                <span className="block text-[10px] text-slate-400 truncate">
                  {spec.label}
                </span>
                <span className="block text-xs font-medium text-slate-100 font-mono-tabular truncate">
                  {spec.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* UNIFIED COLLAPSIBLE BOTTOM CONTROL DOCK */}
      {!isTitleScreen && (
        <div
          className={`pointer-events-none fixed bottom-2 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center ${
            tab === "drive" ? "w-[min(780px,95vw)]" : "w-[min(680px,94vw)]"
          } transition-transform duration-200 ${
            zenMode ? "translate-y-[calc(100%-26px)]" : "translate-y-0"
          }`}
        >
          <button
            type="button"
            onClick={() => {
              jetbotAudio.playUiClick();
              setZenMode((prev) => !prev);
            }}
            className="pointer-events-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-t-lg bg-[#0b1015]/95 border border-b-0 border-white/15 text-[10px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {zenMode ? (
              <>
                <ChevronUp className="w-3 h-3 text-emerald-400" />
                <span>Mở điều khiển (H)</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3 h-3 text-emerald-400" />
                <span>Thu gọn (H)</span>
              </>
            )}
          </button>

          <div className="pointer-events-auto w-full rounded-xl bg-[#0b1015]/94 border border-white/15 px-3 py-1.5 shadow-2xl">
            {tab !== "drive" ? (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="explode-slider"
                    className="text-[11px] font-medium text-slate-300 whitespace-nowrap"
                  >
                    Tách lớp
                  </label>
                  <input
                    id="explode-slider"
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(explodeTarget * 100)}
                    onChange={(e) =>
                      setExplodeTarget(Number(e.target.value) / 100)
                    }
                    className="jetbot-slider w-20"
                  />
                  <span className="text-[11px] text-emerald-400 font-mono-tabular w-8 text-right">
                    {Math.round(explodeTarget * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    Màu:
                  </span>
                  <div className="flex items-center gap-1">
                    {(Object.keys(CHASSIS_FINISHES) as ChassisFinish[]).map(
                      (key) => {
                        const finish = CHASSIS_FINISHES[key];
                        const active = chassisFinish === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              jetbotAudio.playUiClick();
                              setChassisFinish(key);
                            }}
                            title={finish.label}
                            aria-label={finish.label}
                            className={`w-4.5 h-4.5 rounded-full border-2 transition-transform cursor-pointer ${
                              active
                                ? "border-white scale-110"
                                : "border-white/25 hover:scale-105"
                            }`}
                            style={{ backgroundColor: finish.css }}
                          />
                        );
                      },
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    ["perspective", "front", "top", "lidar"] as CameraPreset[]
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        jetbotAudio.playUiClick();
                        setAutoRotate(false);
                        bridgeRef.current?.focusCameraPreset(preset);
                      }}
                      className="px-2 py-1 rounded-md bg-[#131b24] hover:bg-[#1c2836] border border-white/10 text-[10px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {CAMERA_PRESETS[preset].label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    jetbotAudio.playUiClick();
                    setAutoRotate((prev) => !prev);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoRotate
                      ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-300"
                      : "bg-[#131b24] border-white/10 text-slate-300 hover:text-white"
                  }`}
                >
                  <RotateCw className="w-3 h-3" />
                  <span>Tự xoay</span>
                </button>
              </div>
            ) : (
              /* COMPACT 2-ROW DRIVE & LAB CONTROLS */
              <div className="flex flex-col gap-1.5">
                {/* Row 1: Speed, Camera, Space, D-Pad & Quick Actions */}
                <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5">
                  <div className="flex items-center gap-2 text-[11px] font-mono-tabular">
                    <span className="font-semibold text-white">
                      {telemetry.speed.toFixed(1)} m/s
                    </span>
                    <span className="text-slate-600">·</span>
                    {arenaMap === "track" ? (
                      <span className="text-sky-300">
                        Màn {telemetry.stage} · Đích {distanceToFinishM}m
                      </span>
                    ) : (
                      <span className="text-emerald-400">
                        T{selectedStationIndex + 1}({activeStationCoord.x},
                        {activeStationCoord.z})
                      </span>
                    )}
                  </div>

                  {/* Camera Mode & Center Robot */}
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ["free", "Tự do"],
                        ["top", "Trên"],
                        ["chase", "Theo sau"],
                      ] as Array<[DriveCameraMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          jetbotAudio.playUiClick();
                          setDriveCameraMode(mode);
                          bridgeRef.current?.focusDriveCamera(mode);
                        }}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          driveCameraMode === mode
                            ? "bg-emerald-600 border-emerald-500 text-white"
                            : "bg-[#131b24] border-white/10 text-slate-300 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        jetbotAudio.playUiClick();
                        if (driveCameraMode === "chase") {
                          setDriveCameraMode("free");
                        }
                        bridgeRef.current?.centerOnRobot();
                      }}
                      title="Định tâm góc nhìn về JetBot (Phím C)"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#131b24] hover:bg-[#1c2836] border border-white/10 text-[10px] font-medium text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Crosshair className="w-2.5 h-2.5" />
                      <span>Tâm (C)</span>
                    </button>
                  </div>

                  {/* 2-Map Switcher (Vòng đua vs Đường đua) + Theme for Vòng đua */}
                  <div className="flex items-center gap-1">
                    <div
                      role="group"
                      aria-label="Chọn bản đồ"
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#131b24] border border-white/12"
                    >
                      <button
                        type="button"
                        onClick={() => handleArenaMapSwitch("circuit")}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          arenaMap === "circuit"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-300 hover:text-white"
                        }`}
                      >
                        Vòng đua
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArenaMapSwitch("track")}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          arenaMap === "track"
                            ? "bg-sky-600 text-white"
                            : "text-slate-300 hover:text-white"
                        }`}
                      >
                        Đường đua
                      </button>
                    </div>

                    {arenaMap === "circuit" && (
                      <button
                        type="button"
                        onClick={() =>
                          handleArenaThemeSwitch(
                            arenaTheme === "gazebo" ? "cyber" : "gazebo",
                          )
                        }
                        title="Đổi giao diện Phòng Lab / Neon"
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          arenaTheme === "cyber"
                            ? "bg-rose-900/70 border-rose-500/60 text-white"
                            : "bg-slate-200 border-white text-slate-900"
                        }`}
                      >
                        {arenaTheme === "gazebo" ? "Lab" : "Neon"}
                      </button>
                    )}
                  </div>

                  {/* Compact D-Pad */}
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label="Rẽ trái"
                      onPointerDown={() =>
                        bridgeRef.current?.setVirtualDrive({ left: true })
                      }
                      onPointerUp={() =>
                        bridgeRef.current?.setVirtualDrive({ left: false })
                      }
                      onPointerLeave={() =>
                        bridgeRef.current?.setVirtualDrive({ left: false })
                      }
                      className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-[#131b24] active:bg-emerald-600 border border-white/12 text-slate-200 cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Tiến lên"
                      onPointerDown={() =>
                        bridgeRef.current?.setVirtualDrive({ forward: true })
                      }
                      onPointerUp={() =>
                        bridgeRef.current?.setVirtualDrive({ forward: false })
                      }
                      onPointerLeave={() =>
                        bridgeRef.current?.setVirtualDrive({ forward: false })
                      }
                      className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-[#131b24] active:bg-emerald-600 border border-white/12 text-slate-200 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Lùi lại"
                      onPointerDown={() =>
                        bridgeRef.current?.setVirtualDrive({ backward: true })
                      }
                      onPointerUp={() =>
                        bridgeRef.current?.setVirtualDrive({ backward: false })
                      }
                      onPointerLeave={() =>
                        bridgeRef.current?.setVirtualDrive({ backward: false })
                      }
                      className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-[#131b24] active:bg-emerald-600 border border-white/12 text-slate-200 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Rẽ phải"
                      onPointerDown={() =>
                        bridgeRef.current?.setVirtualDrive({ right: true })
                      }
                      onPointerUp={() =>
                        bridgeRef.current?.setVirtualDrive({ right: false })
                      }
                      onPointerLeave={() =>
                        bridgeRef.current?.setVirtualDrive({ right: false })
                      }
                      className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-[#131b24] active:bg-emerald-600 border border-white/12 text-slate-200 cursor-pointer"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Pulse & Pause */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => bridgeRef.current?.triggerPulse()}
                      disabled={telemetry.pulseCooldownPct < 1}
                      title="Xung Lidar (Space)"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-950/50 disabled:text-slate-400 text-white text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Radar className="w-3 h-3" />
                      <span>
                        {telemetry.pulseCooldownPct >= 1
                          ? "Xung"
                          : `${Math.round(telemetry.pulseCooldownPct * 100)}%`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleTogglePause}
                      title="Tạm dừng"
                      aria-label="Tạm dừng"
                      className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-[#131b24] hover:bg-[#1c2836] border border-white/12 text-slate-200 transition-colors cursor-pointer"
                    >
                      <Pause className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Row 2: Heading Adjustment + Station 1-4 Position Adjustment */}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1 border-t border-white/8">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-medium text-slate-300 whitespace-nowrap">
                      Hướng:
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleAdjustHeading(telemetry.headingDeg - 30)
                      }
                      title="Xoay hướng xe -30°"
                      className="w-5 h-5 inline-flex items-center justify-center rounded bg-[#131b24] hover:bg-[#1c2836] border border-white/12 text-slate-200 cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                    </button>
                    <input
                      type="range"
                      aria-label="Điều chỉnh hướng đi của JetBot"
                      min={0}
                      max={359}
                      value={Math.round(telemetry.headingDeg) % 360}
                      onChange={(e) =>
                        handleAdjustHeading(Number(e.target.value))
                      }
                      className="jetbot-slider w-20"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleAdjustHeading(telemetry.headingDeg + 30)
                      }
                      title="Xoay hướng xe +30°"
                      className="w-5 h-5 inline-flex items-center justify-center rounded bg-[#131b24] hover:bg-[#1c2836] border border-white/12 text-slate-200 cursor-pointer"
                    >
                      <RotateCw className="w-2.5 h-2.5" />
                    </button>
                    <span className="text-[10px] text-sky-400 font-mono-tabular w-8">
                      {Math.round(telemetry.headingDeg)}°
                    </span>
                  </div>

                  {arenaMap === "track" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-medium text-emerald-300 whitespace-nowrap">
                        Màn {telemetry.stage} · Vượt chướng ngại về đích
                      </span>
                      <button
                        type="button"
                        onClick={() => handleTrackStageSelect(telemetry.stage)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#131b24] hover:bg-[#1c2836] border border-white/12 text-[10px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Chơi lại màn</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleTrackStageSelect(telemetry.stage + 1)
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Flag className="w-2.5 h-2.5" />
                        <span>Màn sau</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-medium text-slate-300 whitespace-nowrap">
                        Trạm:
                      </span>
                      <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#131b24] border border-white/12">
                        {[0, 1, 2, 3].map((idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              jetbotAudio.playUiClick();
                              setSelectedStationIndex(idx);
                            }}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold font-mono-tabular cursor-pointer transition-colors ${
                              selectedStationIndex === idx
                                ? "bg-emerald-600 text-white"
                                : "text-slate-300 hover:text-white"
                            }`}
                          >
                            {idx + 1}
                          </button>
                        ))}
                      </div>
                      <label className="inline-flex items-center gap-1 text-[10px] text-slate-300 font-mono-tabular">
                        <span>X</span>
                        <input
                          type="range"
                          aria-label={`Vị trí X của trạm ${selectedStationIndex + 1}`}
                          min={-36}
                          max={36}
                          value={activeStationCoord.x}
                          onChange={(e) =>
                            handleUpdateStationCoords(
                              Number(e.target.value),
                              activeStationCoord.z,
                            )
                          }
                          className="jetbot-slider w-14"
                        />
                        <span className="w-6 text-right text-emerald-400">
                          {activeStationCoord.x}
                        </span>
                      </label>
                      <label className="inline-flex items-center gap-1 text-[10px] text-slate-300 font-mono-tabular">
                        <span>Z</span>
                        <input
                          type="range"
                          aria-label={`Vị trí Z của trạm ${selectedStationIndex + 1}`}
                          min={-36}
                          max={36}
                          value={activeStationCoord.z}
                          onChange={(e) =>
                            handleUpdateStationCoords(
                              activeStationCoord.x,
                              Number(e.target.value),
                            )
                          }
                          className="jetbot-slider w-14"
                        />
                        <span className="w-6 text-right text-emerald-400">
                          {activeStationCoord.z}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          jetbotAudio.playUiClick();
                          setPlacingStation((prev) => !prev);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          placingStation
                            ? "bg-amber-600 border-amber-400 text-white"
                            : "bg-[#131b24] hover:bg-[#1c2836] border-white/12 text-amber-300"
                        }`}
                      >
                        <MapPin className="w-2.5 h-2.5" />
                        <span>
                          {placingStation
                            ? `Nhấp sàn T${selectedStationIndex + 1}...`
                            : "Chọn sàn"}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PAUSE MODAL ONLY (NO COMPLETION POPUP) */}
      {tab === "drive" && gamePhase === "paused" && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/68 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0d1218] border border-white/15 p-6 shadow-2xl text-center">
            <div className="mx-auto w-12 h-12 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mb-3">
              <Pause className="w-6 h-6" />
            </div>

            <h2 className="font-display text-2xl font-bold text-white">
              Đang Tạm Dừng
            </h2>

            <p className="mt-2 text-sm text-slate-300">
              Nhấn Tiếp tục hoặc Esc để quay lại điều khiển JetBot.
            </p>

            <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setGamePhase("playing")}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Tiếp tục</span>
              </button>

              <button
                type="button"
                onClick={() => startDriveMission()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#141d26] hover:bg-[#1c2834] border border-white/12 text-slate-200 text-sm font-medium cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Đặt lại xe</span>
              </button>

              <button
                type="button"
                onClick={enterModelInspection}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#141d26] hover:bg-[#1c2834] border border-white/12 text-slate-200 text-sm font-medium cursor-pointer"
              >
                <span>Về mô hình 3D</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PARTS CATALOG MODAL */}
      {tab === "parts" && (
        <PartsCatalogModal
          selectedPartId={selectedPartId}
          onInspectPartIn3D={handleInspectPartFromCatalog}
          onClose={() => setTab("model")}
        />
      )}

      {/* AI ENGINEER HIGH-THINKING DRAWER */}
      <AiEngineerDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        tab={tab}
        telemetry={telemetry}
        selectedPartId={selectedPartId}
      />
    </div>
  );
}
