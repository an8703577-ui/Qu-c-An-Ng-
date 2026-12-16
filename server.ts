import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

interface TelemetryContext {
  tab?: string;
  speed?: number;
  headingDeg?: number;
  batteryPct?: number;
  hullIntegrity?: number;
  lidarMinDist?: number;
  stage?: number;
  score?: number;
  autopilotActive?: boolean;
  selectedPartName?: string;
}

function buildSystemInstruction(telemetry?: TelemetryContext): string {
  const telemetrySummary = telemetry
    ? [
        `Chế độ hiện tại: ${telemetry.tab ?? "model"}`,
        `Vận tốc: ${(telemetry.speed ?? 0).toFixed(2)} m/s`,
        `Hướng la bàn: ${Math.round(telemetry.headingDeg ?? 0)}°`,
        `Pin Li-Ion: ${Math.round(telemetry.batteryPct ?? 100)}%`,
        `Độ bền khung: ${Math.round(telemetry.hullIntegrity ?? 100)}%`,
        `Khoảng cách Lidar gần nhất: ${(telemetry.lidarMinDist ?? 0).toFixed(2)} m`,
        `Màn chơi: ${telemetry.stage ?? 1}`,
        `Điểm số: ${telemetry.score ?? 0}`,
        `Tự lái Lidar: ${telemetry.autopilotActive ? "Bật" : "Tắt"}`,
        telemetry.selectedPartName
          ? `Linh kiện đang chọn: ${telemetry.selectedPartName}`
          : "",
      ]
        .filter(Boolean)
        .join(" | ")
    : "Chưa có dữ liệu cảm biến.";

  return [
    "Bạn là Kỹ sư trưởng Robotics chuyên về nền tảng NVIDIA Jetson Nano JetBot, cảm biến RPLIDAR A1/A2, điều khiển vi sai (differential drive), thị giác máy tính (CSI Camera) và điều hướng tự hành ROS/SLAM.",
    "Hãy trả lời hoàn toàn bằng tiếng Việt tự nhiên, súc tích, có cấu trúc rõ ràng, chính xác về mặt toán học và kỹ thuật phần cứng.",
    "Khi người dùng hỏi về chiến thuật lái xe, cân chỉnh PID, thuật toán tránh vật cản từ Lidar, hoặc thông số phần cứng của JetBot, hãy liên hệ trực tiếp với dữ liệu telemetry thực tế dưới đây nếu phù hợp:",
    `[Telemetry trực tiếp]: ${telemetrySummary}`,
    "Không bịa đặt chỉ số không có thật. Dùng công thức hoặc gạch đầu dòng ngắn gọn dễ đọc.",
  ].join("\n\n");
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.post("/api/assistant", async (req, res) => {
    try {
      const { prompt, telemetry } = req.body as {
        prompt?: string;
        telemetry?: TelemetryContext;
      };

      if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
        res.status(400).json({ error: "Vui lòng nhập câu hỏi kỹ thuật." });
        return;
      }

      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trong Settings > Secrets. Vui lòng thêm khóa API để sử dụng Trợ lý Kỹ thuật AI.",
        });
        return;
      }

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: prompt.trim(),
        system_instruction: buildSystemInstruction(telemetry),
        generation_config: {
          thinking_level: "high",
        },
        store: false,
      });

      const thoughtSummaries: string[] = [];
      if (Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          if (step && step.type === "thought" && Array.isArray(step.summary)) {
            const text = step.summary
              .filter(
                (block): block is { type: "text"; text: string } =>
                  Boolean(block) &&
                  block.type === "text" &&
                  typeof block.text === "string",
              )
              .map((block) => block.text)
              .join("");
            if (text.trim()) {
              thoughtSummaries.push(text.trim());
            }
          }
        }
      }

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({
          error: "Mô hình AI không trả về nội dung văn bản hợp lệ.",
        });
        return;
      }

      res.json({
        answer,
        thinkingSummary: thoughtSummaries.join("\n\n") || null,
        model: "gemini-4-hydrogen",
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Lỗi kết nối tới dịch vụ Gemini AI.";
      const status =
        typeof err === "object" &&
        err !== null &&
        "status" in err &&
        typeof (err as { status?: unknown }).status === "number"
          ? (err as { status: number }).status
          : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: message,
      });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`JetBot 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
