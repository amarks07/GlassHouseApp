import Svg, { Circle, Line, Rect } from 'react-native-svg';

/** Hand-drawn icons in the same 24×24, round-stroke style as the Lucide set. */
type P = { size?: number; color?: string; strokeWidth?: number };

const base = (size: number, color: string, strokeWidth: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: color,
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

/** Widget list: rows, each a dot, a line of text and a pill button on the right. */
export function WidgetListIcon({ size = 24, color = '#000', strokeWidth = 2 }: P) {
  return (
    <Svg {...base(size, color, strokeWidth)}>
      {[5.5, 12, 18.5].map((y) => [
        <Circle key={`c${y}`} cx={4} cy={y} r={1.4} />,
        <Line key={`l${y}`} x1={8} y1={y} x2={12.5} y2={y} />,
        <Rect key={`r${y}`} x={15.5} y={y - 1.8} width={6} height={3.6} rx={1.8} />,
      ])}
    </Svg>
  );
}

/** Widget group: one tile holding a 2×2 set of buttons. */
export function WidgetGroupIcon({ size = 24, color = '#000', strokeWidth = 2 }: P) {
  return (
    <Svg {...base(size, color, strokeWidth)}>
      <Rect x={2.5} y={2.5} width={19} height={19} rx={5} />
      <Rect x={6.5} y={6.5} width={4.5} height={4.5} rx={1.3} />
      <Rect x={13} y={6.5} width={4.5} height={4.5} rx={1.3} />
      <Rect x={6.5} y={13} width={4.5} height={4.5} rx={1.3} />
      <Rect x={13} y={13} width={4.5} height={4.5} rx={1.3} />
    </Svg>
  );
}

/** Light sliders: two tall slider tracks with their fill levels. */
export function LightSlidersIcon({ size = 24, color = '#000', strokeWidth = 2 }: P) {
  return (
    <Svg {...base(size, color, strokeWidth)}>
      <Rect x={4.5} y={2.5} width={6} height={19} rx={3} />
      <Rect x={13.5} y={2.5} width={6} height={19} rx={3} />
      <Line x1={6.5} y1={11} x2={8.5} y2={11} />
      <Line x1={15.5} y1={15.5} x2={17.5} y2={15.5} />
    </Svg>
  );
}
