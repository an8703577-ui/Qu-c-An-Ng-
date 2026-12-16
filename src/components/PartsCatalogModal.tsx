import { Crosshair, Layers, X } from "lucide-react";
import { JETBOT_PARTS } from "../data/jetbotParts";
import type { JetBotPartId } from "../types/jetbot";

interface PartsCatalogModalProps {
  selectedPartId: JetBotPartId | null;
  onInspectPartIn3D: (partId: JetBotPartId) => void;
  onClose: () => void;
}

export function PartsCatalogModal({
  selectedPartId,
  onInspectPartIn3D,
  onClose,
}: PartsCatalogModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4 sm:p-6">
      <div className="relative flex flex-col w-full max-w-5xl max-h-[84vh] rounded-2xl bg-[#0d1218] border border-white/12 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Bảng Linh Kiện &amp; Kiến Trúc Phần Cứng JetBot
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              10 cụm cơ điện tử chuẩn NVIDIA Jetson Nano · Chọn một linh kiện để
              phóng to trực tiếp trên mô hình 3D
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Đóng bảng linh kiện"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="jetbot-scroll overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {JETBOT_PARTS.map((part, idx) => {
            const isSelected = selectedPartId === part.id;
            return (
              <div
                key={part.id}
                className={`flex flex-col justify-between rounded-xl p-4 border transition-colors ${
                  isSelected
                    ? "bg-emerald-950/35 border-emerald-500/60"
                    : "bg-[#121922] border-white/10 hover:border-white/25"
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs text-emerald-400 font-mono-tabular">
                      {String(idx + 1).padStart(2, "0")}. {part.category}
                    </span>
                    <span className="text-xs text-slate-400 truncate max-w-[180px]">
                      {part.materialNote}
                    </span>
                  </div>

                  <h3 className="mt-1.5 font-display text-base font-semibold text-white">
                    {part.nameVi}
                  </h3>

                  <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                    {part.descriptionVi}
                  </p>

                  <dl className="mt-3 pt-3 border-t border-white/8 grid grid-cols-3 gap-2">
                    {part.specs.map((spec) => (
                      <div key={spec.label}>
                        <dt className="text-[11px] text-slate-400 truncate">
                          {spec.label}
                        </dt>
                        <dd className="text-xs font-medium text-slate-100 font-mono-tabular truncate">
                          {spec.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="mt-4 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => onInspectPartIn3D(part.id)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Soi chi tiết trên mô hình 3D</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between px-6 py-3 border-t border-white/10 bg-[#0a0e13] text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Mẹo: Nhấp trực tiếp vào từng bộ phận trên mô hình 3D hoặc kéo thanh
              Tách lớp để quan sát kết cấu bên trong.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
