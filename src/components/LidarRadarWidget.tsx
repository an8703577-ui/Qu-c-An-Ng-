interface LidarRadarWidgetProps {
  rays: number[];
  minDist: number;
  headingDeg: number;
}

export function LidarRadarWidget({
  rays,
  minDist,
  headingDeg,
}: LidarRadarWidgetProps) {
  const size = 96;
  const center = size / 2;
  const maxRange = 26;
  const maxRadius = 38;

  const points: string[] = [];
  for (let i = 0; i < rays.length; i++) {
    const angle = -(i / rays.length) * Math.PI * 2 - Math.PI / 2;
    const norm = Math.min(1, rays[i] / maxRange);
    const r = norm * maxRadius;
    const x = center + Math.cos(angle) * r;
    const y = center + Math.sin(angle) * r;
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  const danger = minDist < 3.6;

  return (
    <div className="pointer-events-none select-none rounded-xl bg-[#0b1015]/90 border border-white/12 p-2 shadow-lg">
      <div className="flex items-center justify-between gap-2 mb-1 text-[10px]">
        <span className="font-medium text-slate-300">LIDAR</span>
        <span
          className={`font-mono-tabular font-semibold ${
            danger ? "text-rose-400" : "text-emerald-400"
          }`}
        >
          {minDist.toFixed(1)} m
        </span>
      </div>

      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="block"
      >
        <circle
          cx={center}
          cy={center}
          r={maxRadius}
          fill="#070b0f"
          stroke="rgba(16, 185, 129, 0.25)"
          strokeWidth="1"
        />
        <circle
          cx={center}
          cy={center}
          r={maxRadius * 0.66}
          fill="none"
          stroke="rgba(255, 255, 255, 0.08)"
          strokeDasharray="2 3"
        />
        <circle
          cx={center}
          cy={center}
          r={maxRadius * 0.33}
          fill="none"
          stroke="rgba(255, 255, 255, 0.08)"
        />
        <line
          x1={center}
          y1={center - maxRadius}
          x2={center}
          y2={center + maxRadius}
          stroke="rgba(255,255,255,0.07)"
        />
        <line
          x1={center - maxRadius}
          y1={center}
          x2={center + maxRadius}
          y2={center}
          stroke="rgba(255,255,255,0.07)"
        />

        {points.length > 0 && (
          <polygon
            points={points.join(" ")}
            fill="rgba(16, 185, 129, 0.16)"
            stroke="#10b981"
            strokeWidth="1.25"
          />
        )}

        {/* Robot orientation arrow */}
        <polygon
          points={`${center},${center - 6} ${center - 3.5},${center + 4.5} ${center + 3.5},${center + 4.5}`}
          fill="#38bdf8"
        />
      </svg>

      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular">
        <span>Hướng</span>
        <span>{Math.round(headingDeg)}°</span>
      </div>
    </div>
  );
}
