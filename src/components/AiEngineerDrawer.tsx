import { useState } from "react";
import { Brain, ChevronDown, ChevronUp, Send, X } from "lucide-react";
import type { AppTab, JetBotPartId, TelemetrySnapshot } from "../types/jetbot";
import { JETBOT_PART_MAP } from "../data/jetbotParts";

interface AiMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  thinkingSummary?: string | null;
  error?: boolean;
}

interface AiEngineerDrawerProps {
  open: boolean;
  onClose: () => void;
  tab: AppTab;
  telemetry: TelemetrySnapshot;
  selectedPartId: JetBotPartId | null;
}

const PRESET_PROMPTS = [
  "Phân tích động học vi sai (differential drive) của JetBot với bánh 65mm và cách tính vận tốc góc từ tốc độ 2 bánh.",
  "Giải thích cách dùng dữ liệu 72 tia RPLIDAR hiện tại để lập trình thuật toán tránh vật cản phản xạ (Reactive Obstacle Avoidance).",
  "Tại sao Jetson Nano cần khối tản nhiệt đa lá và mạch Buck 5V/4A riêng biệt khi chạy đồng thời Camera CSI và Lidar?",
  "Đề xuất bộ tham số PID bám mục tiêu tối ưu dựa trên vận tốc và khoảng cách Lidar hiện tại của robot.",
];

export function AiEngineerDrawer({
  open,
  onClose,
  tab,
  telemetry,
  selectedPartId,
}: AiEngineerDrawerProps) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const submitQuery = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const userMsg: AiMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          telemetry: {
            tab,
            speed: telemetry.speed,
            headingDeg: telemetry.headingDeg,
            batteryPct: telemetry.batteryPct,
            hullIntegrity: telemetry.hullIntegrity,
            lidarMinDist: telemetry.lidarMinDist,
            stage: telemetry.stage,
            score: telemetry.score,
            autopilotActive: telemetry.autopilotActive,
            selectedPartName: selectedPartId
              ? JETBOT_PART_MAP[selectedPartId]?.nameVi
              : undefined,
          },
        }),
      });

      const data = (await response.json()) as {
        answer?: string;
        thinkingSummary?: string | null;
        error?: string;
      };

      if (!response.ok || data.error) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text:
              data.error ||
              "Không thể kết nối tới Trợ lý Kỹ thuật AI. Vui lòng thử lại.",
            error: true,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: data.answer || "",
            thinkingSummary: data.thinkingSummary ?? null,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: "Lỗi mạng khi gửi truy vấn tới máy chủ.",
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-end bg-black/55 p-3 sm:p-5">
      <aside className="flex flex-col w-full max-w-lg h-full max-h-[90vh] rounded-2xl bg-[#0d1218] border border-white/12 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Brain className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Cố Vấn Kỹ Thuật JetBot
              </h2>
              <p className="text-[11px] text-slate-400">
                Chế độ suy luận chuyên sâu · Đọc trực tiếp telemetry 3D
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Đóng cố vấn kỹ thuật"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Telemetry Snapshot Strip */}
        <div className="px-5 py-2.5 bg-[#090d12] border-b border-white/8 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 font-mono-tabular">
          <span>Vận tốc: {telemetry.speed.toFixed(1)} m/s</span>
          <span>Lidar Min: {telemetry.lidarMinDist.toFixed(1)} m</span>
          <span>Pin: {Math.round(telemetry.batteryPct)}%</span>
          {selectedPartId && (
            <span className="text-emerald-400 truncate max-w-[180px]">
              Đang chọn: {JETBOT_PART_MAP[selectedPartId]?.shortLabel}
            </span>
          )}
        </div>

        {/* Message List */}
        <div className="jetbot-scroll flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-300 leading-relaxed">
                Đặt câu hỏi chuyên sâu về kiến trúc Jetson Nano, điều khiển vi
                sai, thuật toán tránh vật cản RPLIDAR hoặc chiến thuật hoàn
                thành màn chơi.
              </p>
              <div className="space-y-2 pt-1">
                <p className="text-xs font-medium text-slate-400">
                  Gợi ý truy vấn kỹ thuật:
                </p>
                {PRESET_PROMPTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => submitQuery(preset)}
                    className="w-full text-left p-3 rounded-xl bg-[#131b24] hover:bg-[#192430] border border-white/10 text-xs text-slate-200 leading-relaxed transition-colors cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl p-3.5 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-emerald-950/45 border border-emerald-500/30 text-emerald-50 ml-6"
                    : msg.error
                      ? "bg-rose-950/45 border border-rose-500/40 text-rose-200 mr-4"
                      : "bg-[#131b24] border border-white/10 text-slate-200 mr-4"
                }`}
              >
                {msg.thinkingSummary && (
                  <div className="mb-2.5 border-b border-white/10 pb-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedThinking((prev) => ({
                          ...prev,
                          [msg.id]: !prev[msg.id],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      {expandedThinking[msg.id] ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>Xem chuỗi lập luận suy nghĩ</span>
                    </button>
                    {expandedThinking[msg.id] && (
                      <p className="mt-2 text-xs text-slate-400 whitespace-pre-wrap leading-relaxed">
                        {msg.thinkingSummary}
                      </p>
                    )}
                  </div>
                )}
                <div className="whitespace-pre-wrap">{msg.text}</div>
              </div>
            ))
          )}

          {loading && (
            <div className="rounded-xl p-3.5 bg-[#131b24] border border-white/10 text-xs text-slate-300 mr-4">
              Đang phân tích sâu dữ liệu cảm biến và động học JetBot...
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuery(input);
          }}
          className="p-4 border-t border-white/10 bg-[#090d12] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Nhập câu hỏi về JetBot, Lidar, PID..."
            className="flex-1 bg-[#131b24] border border-white/12 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-sm font-medium transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
}
