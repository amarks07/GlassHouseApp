import {
  Bell,
  Camera,
  Cctv,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudRain,
  CloudSun,
  ExternalLink,
  Fan,
  Film,
  House,
  Image as ImageIcon,
  Lamp,
  LayoutGrid,
  Lightbulb,
  Lock,
  LockOpen,
  Maximize,
  Mic,
  Minus,
  Moon,
  Pencil,
  RefreshCw,
  Server,
  WifiOff,
  Sparkles,
  Plus,
  Settings,
  ShieldCheck,
  Snowflake,
  Sofa,
  Sun,
  Thermometer,
  Trash2,
  Tv,
  Upload,
  Video,
  Warehouse,
  Workflow,
  X,
  Zap,
} from 'lucide-react-native';

import { usePalette } from '@/state/theme';

const icons = {
  bell: Bell,
  refresh: RefreshCw,
  server: Server,
  wifiOff: WifiOff,
  sparkles: Sparkles,
  camera: Camera,
  cctv: Cctv,
  check: Check,
  chevronDown: ChevronDown,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  cloud: Cloud,
  rain: CloudRain,
  cloudSun: CloudSun,
  external: ExternalLink,
  fan: Fan,
  film: Film,
  home: House,
  image: ImageIcon,
  lamp: Lamp,
  grid: LayoutGrid,
  bulb: Lightbulb,
  lock: Lock,
  unlock: LockOpen,
  expand: Maximize,
  mic: Mic,
  minus: Minus,
  moon: Moon,
  pencil: Pencil,
  plus: Plus,
  settings: Settings,
  shield: ShieldCheck,
  snow: Snowflake,
  sofa: Sofa,
  sun: Sun,
  thermo: Thermometer,
  trash: Trash2,
  tv: Tv,
  upload: Upload,
  cam: Video,
  garage: Warehouse,
  flow: Workflow,
  x: X,
  zap: Zap,
} as const;

export type IconName = keyof typeof icons;
export const iconNames = Object.keys(icons) as IconName[];

export function Icon({
  name,
  size = 22,
  color,
  strokeWidth = 1.9,
}: {
  name: IconName | string | undefined;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const p = usePalette();
  const Cmp = icons[(name as IconName) ?? 'bulb'] ?? Lightbulb;
  return <Cmp size={size} color={color ?? p.icon} strokeWidth={strokeWidth} />;
}
