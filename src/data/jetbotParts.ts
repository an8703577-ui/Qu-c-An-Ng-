import type {
  CameraPreset,
  ChassisFinish,
  JetBotPartId,
  JetBotPartInfo,
} from "../types/jetbot";

export const CHASSIS_FINISHES: Record<
  ChassisFinish,
  { label: string; hex: number; css: string; roughness: number; metalness: number }
> = {
  emerald: {
    label: "Xanh PCB",
    hex: 0x2e8b57,
    css: "#2e8b57",
    roughness: 0.34,
    metalness: 0.14,
  },
  obsidian: {
    label: "Carbon Đen",
    hex: 0x1e252b,
    css: "#1e252b",
    roughness: 0.42,
    metalness: 0.28,
  },
  cobalt: {
    label: "Xanh Cobalt",
    hex: 0x1d4ed8,
    css: "#1d4ed8",
    roughness: 0.3,
    metalness: 0.32,
  },
  titanium: {
    label: "Nhôm Titan",
    hex: 0x8b95a1,
    css: "#8b95a1",
    roughness: 0.24,
    metalness: 0.78,
  },
};

export const CAMERA_PRESETS: Record<
  CameraPreset,
  { label: string; position: [number, number, number]; target: [number, number, number] }
> = {
  perspective: {
    label: "3/4 Chuẩn",
    position: [5.4, 4.1, 6.2],
    target: [0, 1.45, 0],
  },
  front: {
    label: "Camera trước",
    position: [0.4, 1.6, 6.8],
    target: [0, 1.25, 0],
  },
  top: {
    label: "Từ trên xuống",
    position: [0, 8.8, 1.2],
    target: [0, 1.2, 0],
  },
  lidar: {
    label: "Cận cảnh Lidar",
    position: [3.2, 4.1, 3.2],
    target: [0, 2.85, 0],
  },
  chase: {
    label: "Góc lái xe",
    position: [0, 4.8, -7.2],
    target: [0, 1.3, 1.8],
  },
};

export const JETBOT_PARTS: JetBotPartInfo[] = [
  {
    id: "base_chassis",
    nameVi: "Khung đế tròn chính (Base Plate)",
    shortLabel: "Khung đế",
    category: "Cơ khí · Kết cấu",
    materialNote: "FR4 / Acrylic cắt CNC dày 3.5 mm",
    specs: [
      { label: "Đường kính", value: "210 mm" },
      { label: "Khuyết bánh xe", value: "Đối xứng 2 bên" },
      { label: "Khối lượng", value: "165 g" },
    ],
    descriptionVi:
      "Tấm đế tròn trọng tâm thấp với hai hốc khuyết bánh xe giúp thu gọn bề rộng tổng thể, tích hợp lỗ bắt ốc tiêu chuẩn cho motor và trụ đồng.",
    explodeOffsetY: -0.75,
    focusTarget: [0, 0.55, 0],
    focusCameraOffset: [4.8, 2.6, 5.2],
  },
  {
    id: "drive_wheels",
    nameVi: "Cụm 2 bánh chủ động & Motor DC",
    shortLabel: "Bánh xe & Motor",
    category: "Truyền động · Vi sai",
    materialNote: "Lốp cao su gai sâu · Mâm nhôm xanh anodized",
    specs: [
      { label: "Đường kính lốp", value: "65 mm" },
      { label: "Kiểu lái", value: "Vi sai 2 bánh (Diff-Drive)" },
      { label: "Tốc độ tối đa", value: "1.45 m/s" },
    ],
    descriptionVi:
      "Hai động cơ DC giảm tốc điều khiển độc lập trái/phải qua cầu H PWM, cho phép robot xoay tại chỗ với bán kính quay bằng 0.",
    explodeOffsetY: -0.35,
    focusTarget: [2.1, 0.8, 0],
    focusCameraOffset: [4.9, 1.7, 3.6],
  },
  {
    id: "caster_wheels",
    nameVi: "Bánh xe phụ đa hướng (Ball Caster)",
    shortLabel: "Bánh phụ",
    category: "Cơ khí · Cân bằng",
    materialNote: "Bi thép mạ chrome độ ma sát thấp",
    specs: [
      { label: "Số lượng", value: "2 cụm (Trước & Sau)" },
      { label: "Đường kính bi", value: "16 mm" },
      { label: "Góc xoay", value: "360° tự do" },
    ],
    descriptionVi:
      "Cặp bi cầu thép đặt tại đầu và đuôi khung đế giúp triệt tiêu độ chúi khi tăng tốc hoặc phanh gấp.",
    explodeOffsetY: -1.1,
    focusTarget: [0, 0.2, 1.75],
    focusCameraOffset: [2.8, 1.2, 4.3],
  },
  {
    id: "battery_pack",
    nameVi: "Khối Pin Li-Ion 3S & Mạch cấp nguồn",
    shortLabel: "Pin & Nguồn",
    category: "Năng lượng · DC-DC",
    materialNote: "Cell 18650 · Buck Converter 5V/4A",
    specs: [
      { label: "Điện áp", value: "11.1V (3S Li-Ion)" },
      { label: "Dung lượng", value: "5200 mAh" },
      { label: "Đầu ra logic", value: "5V / 4A ổn áp" },
    ],
    descriptionVi:
      "Cung cấp nguồn độc lập cho mạch công suất động cơ và nguồn 5V sạch cho Jetson Nano cùng cảm biến Lidar.",
    explodeOffsetY: 0.15,
    focusTarget: [0, 1.0, 0],
    focusCameraOffset: [4.2, 1.9, 3.8],
  },
  {
    id: "brass_standoffs",
    nameVi: "Hệ 8 trụ đồng lục giác nâng tầng",
    shortLabel: "Trụ đồng",
    category: "Cơ khí · Liên kết",
    materialNote: "Đồng thau CNC ren M3",
    specs: [
      { label: "Tầng dưới", value: "4 trụ M3 x 45 mm" },
      { label: "Tầng trên", value: "4 trụ M3 x 35 mm" },
      { label: "Độ cứng vững", value: "Chống rung Lidar" },
    ],
    descriptionVi:
      "Tạo kết cấu 3 tầng thoáng khí cho bo mạch tính toán và giữ mặt phẳng ngang ổn định tuyệt đối cho bộ quét laser.",
    explodeOffsetY: 0.4,
    focusTarget: [1.1, 1.8, 1.1],
    focusCameraOffset: [4.1, 2.5, 4.1],
  },
  {
    id: "jetson_nano",
    nameVi: "Tầng máy tính nhúng Jetson Nano",
    shortLabel: "Bo Jetson Nano",
    category: "Xử lý AI · Biên",
    materialNote: "PCB 4 lớp · GPU 128-core Maxwell",
    specs: [
      { label: "CPU", value: "Quad-core ARM A57" },
      { label: "RAM", value: "4 GB LPDDR4" },
      { label: "Giao tiếp", value: "GPIO 40-pin · CSI · USB 3.0" },
    ],
    descriptionVi:
      "Bộ não trung tâm chạy mạng nơ-ron thị giác máy tính, thuật toán SLAM và xuất xung PWM điều khiển động cơ theo thời gian thực.",
    explodeOffsetY: 0.75,
    focusTarget: [0, 1.65, 0],
    focusCameraOffset: [3.9, 3.0, 4.2],
  },
  {
    id: "heatsink",
    nameVi: "Khối tản nhiệt nhôm đa lá CPU/GPU",
    shortLabel: "Tản nhiệt",
    category: "Nhiệt học · Làm mát",
    materialNote: "Nhôm anodized đen xẻ rãnh",
    specs: [
      { label: "Số lá tản", value: "6 tầng xẻ rãnh" },
      { label: "Công suất tản", value: "TDP 10W thụ động" },
      { label: "Keo tản nhiệt", value: "Thermal pad dẫn 6 W/mK" },
    ],
    descriptionVi:
      "Hấp thụ và khuếch tán nhiệt lượng từ SoC Tegra khi xử lý đồng thời suy luận ảnh camera và lập bản đồ Lidar.",
    explodeOffsetY: 1.25,
    focusTarget: [0, 2.0, 0],
    focusCameraOffset: [3.4, 3.1, 3.4],
  },
  {
    id: "csi_camera",
    nameVi: "Cụm Camera trước & Cáp dẹt CSI",
    shortLabel: "Camera CSI",
    category: "Thị giác · Cảm biến",
    materialNote: "Cảm biến Sony IMX219 · Góc rộng 160°",
    specs: [
      { label: "Độ phân giải", value: "8 MP · 1080p30 / 720p60" },
      { label: "Góc nhìn (FOV)", value: "160° Fisheye" },
      { label: "Kết nối", value: "Cáp ribbon 15-pin MIPI CSI-2" },
    ],
    descriptionVi:
      "Gắn trên giá đỡ chữ L phía mũi robot, truyền luồng hình ảnh độ trễ thấp qua dải cáp ribbon uốn cong trực tiếp vào Jetson Nano.",
    explodeOffsetY: 0.55,
    focusTarget: [0, 1.15, 2.2],
    focusCameraOffset: [2.6, 2.1, 4.8],
  },
  {
    id: "rplidar",
    nameVi: "Cảm biến quét Laser RPLIDAR 360°",
    shortLabel: "RPLIDAR 360°",
    category: "Cảm biến · SLAM",
    materialNote: "Vỏ hợp kim nhám · Thấu kính quang học hồng ngoại",
    specs: [
      { label: "Tốc độ quét", value: "10 Hz (600 RPM)" },
      { label: "Tầm quét", value: "0.15 m – 12.0 m" },
      { label: "Tần số lấy mẫu", value: "8.000 điểm / giây" },
    ],
    descriptionVi:
      "Đặt trên tầng cao nhất để có tầm nhìn 360° không bị che khuất, đo khoảng cách vật cản chính xác phục vụ tránh va chạm và định vị.",
    explodeOffsetY: 1.9,
    focusTarget: [0, 3.05, 0],
    focusCameraOffset: [3.3, 4.1, 3.3],
  },
  {
    id: "wifi_antennas",
    nameVi: "Cặp ăng-ten Wi-Fi băng tần kép",
    shortLabel: "Ăng-ten Wi-Fi",
    category: "Truyền thông · Telemetry",
    materialNote: "Nhựa ABS nhám · Đầu nối SMA mạ vàng",
    specs: [
      { label: "Băng tần", value: "2.4 GHz / 5 GHz MIMO" },
      { label: "Độ lợi", value: "5 dBi đa hướng" },
      { label: "Góc lắp đặt", value: "Nghiêng ±14° phía sau" },
    ],
    descriptionVi:
      "Đảm bảo đường truyền telemetry ROS, luồng video và lệnh điều khiển từ xa ổn định trong môi trường nhiều vật cản.",
    explodeOffsetY: 1.45,
    focusTarget: [0, 2.4, -1.5],
    focusCameraOffset: [4.2, 3.6, -4.6],
  },
];

export const JETBOT_PART_MAP: Record<JetBotPartId, JetBotPartInfo> =
  JETBOT_PARTS.reduce(
    (acc, part) => {
      acc[part.id] = part;
      return acc;
    },
    {} as Record<JetBotPartId, JetBotPartInfo>,
  );
