import {
  ArrowLeft,
  CalendarDays,
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  CircleHelp,
  Clock,
  FileText,
  House,
  Info,
  ListOrdered,
  MessageCircleMore,
  Mic,
  Pause,
  Phone,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Square,
  TriangleAlert,
  Users,
  Volume2,
  Wallet,
  WifiOff,
} from 'lucide-react-native';

import { useTextScale } from '@/design/text-scale';
import { layout, palette } from '@/design/tokens';

/**
 * One rounded outline family (Lucide), medium stroke (spec section 04).
 * Icons are decorative companions to visible Korean labels, so they are
 * hidden from screen readers; the label carries the meaning.
 */
const icons = {
  back: ArrowLeft,
  home: House,
  camera: Camera,
  calendar: CalendarDays,
  wallet: Wallet,
  speaker: Volume2,
  microphone: Mic,
  family: Users,
  shieldAlert: ShieldAlert,
  shieldCheck: ShieldCheck,
  checkCircle: CircleCheck,
  clock: Clock,
  phone: Phone,
  document: FileText,
  info: Info,
  question: CircleHelp,
  alert: TriangleAlert,
  search: Search,
  list: ListOrdered,
  chat: MessageCircleMore,
  car: Car,
  chevronDown: ChevronDown,
  chevronUp: ChevronUp,
  play: Play,
  pause: Pause,
  stop: Square,
  replay: RotateCcw,
  retry: RefreshCw,
  offline: WifiOff,
} as const;

export type IconName = keyof typeof icons;

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

/** Icons grow with enlarged text, but less than the text (capped at 150%). */
const MAX_ICON_SCALE = 1.5;

export function Icon({ name, size = layout.iconSize, color = palette.text }: IconProps) {
  const Glyph = icons[name];
  const scale = Math.min(useTextScale(), MAX_ICON_SCALE);
  return (
    <Glyph
      size={Math.round(size * scale)}
      color={color}
      strokeWidth={2.25}
      style={{ flexShrink: 0 }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    />
  );
}
