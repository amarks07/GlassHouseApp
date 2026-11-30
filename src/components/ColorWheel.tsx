import { useMemo, useRef } from 'react';
import { View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import { hsToHex } from '@/ha/format';

const SEGMENTS = 72;

/** Hue/saturation wheel. Hue = angle (0° at top, clockwise), saturation = distance from center. */
export function ColorWheel({
  size,
  hs,
  onChange,
  disabled,
}: {
  size: number;
  hs: [number, number];
  onChange: (hs: [number, number], final: boolean) => void;
  disabled?: boolean;
}) {
  const r = size / 2;
  const last = useRef(0);

  const wedges = useMemo(() => {
    const out: { d: string; color: string }[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const a0 = ((i * 360) / SEGMENTS - 90 - 0.6) * (Math.PI / 180);
      const a1 = (((i + 1) * 360) / SEGMENTS - 90 + 0.6) * (Math.PI / 180);
      const p0 = [r + r * Math.cos(a0), r + r * Math.sin(a0)];
      const p1 = [r + r * Math.cos(a1), r + r * Math.sin(a1)];
      out.push({ d: `M${r} ${r} L${p0[0]} ${p0[1]} A${r} ${r} 0 0 1 ${p1[0]} ${p1[1]} Z`, color: hsToHex(((i + 0.5) * 360) / SEGMENTS, 100) });
    }
    return out;
  }, [r]);

  const pick = (x: number, y: number, final: boolean) => {
    const dx = x - r;
    const dy = y - r;
    let angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (angle < 0) angle += 360;
    const sat = Math.min(1, Math.sqrt(dx * dx + dy * dy) / r) * 100;
    const now = Date.now();
    if (final || now - last.current > 200) {
      last.current = now;
      onChange([Math.round(angle), Math.round(sat)], final);
    }
  };

  const pan = usePanGesture({
    runOnJS: true,
    enabled: !disabled,
    minDistance: 0,
    onUpdate: (e) => pick(e.x, e.y, false),
    onDeactivate: (e) => pick(e.x, e.y, true),
  });
  const tap = useTapGesture({ runOnJS: true, enabled: !disabled, onActivate: (e) => pick(e.x, e.y, true) });
  const gesture = useExclusiveGestures(pan, tap);

  const rad = ((hs[0] - 90) * Math.PI) / 180;
  const dist = (Math.min(100, hs[1]) / 100) * (r - 14);
  const kx = r + dist * Math.cos(rad);
  const ky = r + dist * Math.sin(rad);

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ width: size, height: size, opacity: disabled ? 0.35 : 1 }} accessibilityLabel="Color wheel">
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="white" cx={r} cy={r} r={r} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor="#ffffff" stopOpacity={1} />
              <Stop offset="0.75" stopColor="#ffffff" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          {wedges.map((w, i) => (
            <Path key={i} d={w.d} fill={w.color} />
          ))}
          <Circle cx={r} cy={r} r={r} fill="url(#white)" />
          <Circle cx={r} cy={r} r={r - 2} fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth={4} />
          <Circle cx={kx} cy={ky} r={14} fill={hsToHex(hs[0], hs[1])} stroke="#fff" strokeWidth={4} />
        </Svg>
      </View>
    </GestureDetector>
  );
}
