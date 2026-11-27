import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** Line icons drawn in the same style as the prototype (24px grid, 2px stroke). */
const ICONS = {
  home: <Path d="M3 11l9-7 9 7M5 10v10h14V10" />,
  calendar: (
    <>
      <Rect x={3} y={5} width={18} height={16} rx={2} />
      <Path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  mic: (
    <>
      <Rect x={9} y={3} width={6} height={11} rx={3} />
      <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  box: <Path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10" />,
  wallet: (
    <>
      <Rect x={3} y={6} width={18} height={14} rx={2} />
      <Path d="M3 10h18M16 15h2" />
    </>
  ),
  menu: <Path d="M4 7h16M4 12h16M4 17h16" />,
  back: <Path d="M15 5l-7 7 7 7" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  user: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
    </>
  ),
  users: (
    <>
      <Circle cx={9} cy={8} r={3.5} />
      <Path d="M2 20c.8-3.5 3.5-5.5 7-5.5s6.2 2 7 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .7 3.4 2.5 4 5.5" />
    </>
  ),
  fuel: <Path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M14 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3M7 8h4" />,
  money: (
    <>
      <Rect x={2} y={6} width={20} height={12} rx={2} />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  route: (
    <>
      <Circle cx={6} cy={19} r={2} />
      <Circle cx={18} cy={5} r={2} />
      <Path d="M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8" />
    </>
  ),
  pin: (
    <>
      <Path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z" />
      <Circle cx={12} cy={9} r={2.5} />
    </>
  ),
  chevron: <Path d="M9 6l6 6-6 6" />,
  car: (
    <>
      <Path d="M5 17h14M3 13l2-6h14l2 6v4H3z" />
      <Circle cx={7} cy={17} r={2} />
      <Circle cx={17} cy={17} r={2} />
    </>
  ),
  send: <Path d="M4 12l16-8-6 16-2-7z" />,
  phone: <Path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  chat: <Path d="M4 20l1.5-4A8 8 0 1 1 8 19z" />,
  wrench: <Path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />,
  chart: <Path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  settings: (
    <>
      <Circle cx={12} cy={12} r={3} />
      <Path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  ),
  shield: <Path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
  cloud: <Path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 9a4.5 4.5 0 0 1-1 9zM12 11v6M9.5 14.5L12 17l2.5-2.5" />,
  gauge: <Path d="M12 14l4-4M3.5 17a9 9 0 1 1 17 0" />,
  check: <Path d="M5 12l5 5L20 7" />,
  x: <Path d="M6 6l12 12M18 6L6 18" />,
  edit: <Path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  trash: <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  camera: (
    <>
      <Path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <Circle cx={12} cy={13} r={3.5} />
    </>
  ),
  search: (
    <>
      <Circle cx={11} cy={11} r={7} />
      <Path d="M21 21l-5-5" />
    </>
  ),
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </>
  ),
  swap: <Path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
  lock: (
    <>
      <Rect x={5} y={11} width={14} height={10} rx={2} />
      <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  copy: <Path d="M8 8h11v13H8zM5 16H4V3h11v1" />,
  play: <Path d="M7 4l13 8-13 8z" />,
  pause: <Path d="M7 4v16M17 4v16" />,
  stop: <Rect x={6} y={6} width={12} height={12} rx={1.5} />,
  alert: <Path d="M12 3l10 18H2zM12 10v5M12 18v.5" />,
  download: <Path d="M12 3v12M7 10l5 5 5-5M4 21h16" />,
  upload: <Path d="M12 21V9M7 14l5-5 5 5M4 3h16" />,
  arrowUp: <Path d="M12 19V5M5 12l7-7 7 7" />,
  arrowDown: <Path d="M12 5v14M5 12l7 7 7-7" />,
  garage: <Path d="M3 21V9l9-5 9 5v12M7 21v-8h10v8M7 17h10" />,
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color, strokeWidth = 2 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </Svg>
  );
}
