/** Visual tokens shared across the app. */

export const colors = {
  text: '#ffffff',
  textDim: 'rgba(255,255,255,0.7)',
  textFaint: 'rgba(255,255,255,0.55)',
  dark: '#1c1c1e',
  darkDim: 'rgba(28,28,30,0.6)',
  green: '#34c759',
  orange: '#ff9f0a',
  red: '#ff453a',
  blue: '#0a84ff',
  /** button fills that keep white text at WCAG AA (≥ 4.5:1) */
  blueStrong: '#0060df',
  redStrong: '#d70015',
  warm: '#ffcf7a',
  warmIcon: '#5a3a00',
  heat: '#ff7a45',
  track: 'rgba(120,120,128,0.32)',
  divider: 'rgba(255,255,255,0.12)',
};

export const radius = { tile: 24, sheet: 32, pill: 999, control: 12 };

export type GlassStyle = 'clear' | 'regular' | 'frosted' | 'tinted';
export type ColorScheme = 'dark' | 'light';
export type ThemeMode = 'system' | ColorScheme;

interface GlassTokens {
  fill: string;
  activeFill: string;
  border: string;
  intensity: number;
}

/** Everything that changes between light and dark mode. */
export interface Palette {
  scheme: ColorScheme;
  text: string;
  textDim: string;
  textFaint: string;
  icon: string;
  iconDim: string;
  /** text/icons on an "on" tile (bright glass) */
  onActive: string;
  onActiveDim: string;
  /** selected chip / segment */
  selected: string;
  onSelected: string;
  surface: string;
  surfaceStrong: string;
  surfaceSoft: string;
  bubbleIdle: string;
  border: string;
  divider: string;
  track: string;
  input: string;
  placeholder: string;
  overlay: string;
  sheetFill: string;
  blurTint: 'dark' | 'light';
  glass: Record<GlassStyle, GlassTokens>;
  dashed: string;
}

export const palettes: Record<ColorScheme, Palette> = {
  dark: {
    scheme: 'dark',
    text: '#ffffff',
    textDim: 'rgba(255,255,255,0.7)',
    textFaint: 'rgba(255,255,255,0.55)',
    icon: '#ffffff',
    iconDim: 'rgba(255,255,255,0.7)',
    onActive: '#1c1c1e',
    onActiveDim: 'rgba(28,28,30,0.6)',
    selected: 'rgba(255,255,255,0.9)',
    onSelected: '#1c1c1e',
    surface: 'rgba(255,255,255,0.14)',
    surfaceStrong: 'rgba(255,255,255,0.22)',
    surfaceSoft: 'rgba(255,255,255,0.06)',
    bubbleIdle: 'rgba(255,255,255,0.2)',
    border: 'rgba(255,255,255,0.22)',
    divider: 'rgba(255,255,255,0.12)',
    track: 'rgba(120,120,128,0.32)',
    input: 'rgba(0,0,0,0.22)',
    placeholder: 'rgba(255,255,255,0.5)',
    overlay: 'rgba(5,5,15,0.62)',
    sheetFill: 'rgba(34,30,66,0.86)',
    blurTint: 'dark',
    dashed: 'rgba(255,255,255,0.22)',
    glass: {
      clear: { fill: 'rgba(255,255,255,0.06)', activeFill: 'rgba(255,255,255,0.78)', border: 'rgba(255,255,255,0.22)', intensity: 18 },
      regular: { fill: 'rgba(255,255,255,0.14)', activeFill: 'rgba(255,255,255,0.82)', border: 'rgba(255,255,255,0.28)', intensity: 40 },
      frosted: { fill: 'rgba(255,255,255,0.22)', activeFill: 'rgba(255,255,255,0.86)', border: 'rgba(255,255,255,0.34)', intensity: 70 },
      tinted: { fill: 'rgba(40,30,90,0.32)', activeFill: 'rgba(255,255,255,0.82)', border: 'rgba(255,255,255,0.22)', intensity: 50 },
    },
  },
  light: {
    scheme: 'light',
    text: '#1c1c1e',
    textDim: 'rgba(28,28,30,0.62)',
    textFaint: 'rgba(28,28,30,0.45)',
    icon: '#1c1c1e',
    iconDim: 'rgba(28,28,30,0.6)',
    onActive: '#1c1c1e',
    onActiveDim: 'rgba(28,28,30,0.6)',
    selected: '#1c1c1e',
    onSelected: '#ffffff',
    surface: 'rgba(255,255,255,0.55)',
    surfaceStrong: 'rgba(255,255,255,0.8)',
    surfaceSoft: 'rgba(255,255,255,0.35)',
    bubbleIdle: 'rgba(28,28,30,0.08)',
    border: 'rgba(255,255,255,0.8)',
    divider: 'rgba(28,28,30,0.08)',
    track: 'rgba(120,120,128,0.2)',
    input: 'rgba(255,255,255,0.7)',
    placeholder: 'rgba(28,28,30,0.4)',
    overlay: 'rgba(30,30,50,0.34)',
    sheetFill: 'rgba(248,248,252,0.92)',
    blurTint: 'light',
    dashed: 'rgba(28,28,30,0.2)',
    glass: {
      clear: { fill: 'rgba(255,255,255,0.3)', activeFill: 'rgba(255,255,255,0.97)', border: 'rgba(255,255,255,0.7)', intensity: 20 },
      regular: { fill: 'rgba(255,255,255,0.48)', activeFill: 'rgba(255,255,255,0.97)', border: 'rgba(255,255,255,0.8)', intensity: 45 },
      frosted: { fill: 'rgba(255,255,255,0.64)', activeFill: 'rgba(255,255,255,0.98)', border: 'rgba(255,255,255,0.9)', intensity: 75 },
      tinted: { fill: 'rgba(232,226,255,0.55)', activeFill: 'rgba(255,255,255,0.97)', border: 'rgba(255,255,255,0.8)', intensity: 50 },
    },
  },
};

/** @deprecated kept for widgets that only need the dark values on media (camera overlays). */
export const glassStyles = palettes.dark.glass;

export interface Blob {
  color: string;
  /** center, 0–1 relative to the screen */
  x: number;
  y: number;
  /** radius relative to the larger screen side */
  r: number;
}

export interface BackgroundPreset {
  id: string;
  name: string;
  from: string;
  to: string;
  blobs: Blob[];
}

export const backgroundPresets: BackgroundPreset[] = [
  {
    id: 'aurora', name: 'Aurora', from: '#241a5c', to: '#13163d',
    blobs: [
      { color: '#8a5cff', x: 0.18, y: 0.22, r: 0.42 },
      { color: '#19b8ff', x: 0.82, y: 0.12, r: 0.4 },
      { color: '#ff5fa2', x: 0.72, y: 0.82, r: 0.45 },
      { color: '#19d6a8', x: 0.08, y: 0.92, r: 0.4 },
    ],
  },
  {
    id: 'sunset', name: 'Sunset', from: '#ff8a5c', to: '#5b2a86',
    blobs: [
      { color: '#ffb36b', x: 0.2, y: 0.15, r: 0.45 },
      { color: '#ff5e7e', x: 0.85, y: 0.3, r: 0.45 },
      { color: '#7a3cff', x: 0.5, y: 0.95, r: 0.55 },
    ],
  },
  {
    id: 'midnight', name: 'Midnight', from: '#0b1030', to: '#050616',
    blobs: [
      { color: '#3b4cff', x: 0.25, y: 0.2, r: 0.45 },
      { color: '#8a2be2', x: 0.8, y: 0.85, r: 0.45 },
    ],
  },
  {
    id: 'ocean', name: 'Ocean', from: '#0a4f8a', to: '#062a4a',
    blobs: [
      { color: '#00e0c6', x: 0.15, y: 0.8, r: 0.45 },
      { color: '#2f7bff', x: 0.85, y: 0.2, r: 0.45 },
    ],
  },
  {
    id: 'forest', name: 'Forest', from: '#1d4d3a', to: '#0b2219',
    blobs: [
      { color: '#7ddf64', x: 0.2, y: 0.25, r: 0.4 },
      { color: '#0fa38a', x: 0.8, y: 0.75, r: 0.45 },
    ],
  },
  {
    id: 'rose', name: 'Rose', from: '#f37ea8', to: '#7d4bb8',
    blobs: [
      { color: '#ffc3d8', x: 0.2, y: 0.2, r: 0.45 },
      { color: '#c86bfa', x: 0.8, y: 0.8, r: 0.45 },
    ],
  },
  {
    id: 'graphite', name: 'Graphite', from: '#2a2d34', to: '#121316',
    blobs: [
      { color: '#6b7280', x: 0.25, y: 0.2, r: 0.45 },
      { color: '#3f4654', x: 0.8, y: 0.85, r: 0.45 },
    ],
  },
  {
    id: 'dawn', name: 'Dawn', from: '#f6a6c1', to: '#6f86d6',
    blobs: [
      { color: '#ffe29a', x: 0.25, y: 0.15, r: 0.45 },
      { color: '#8fd3fe', x: 0.8, y: 0.6, r: 0.45 },
    ],
  },
];

export const swatchColors = ['#ffd6a0', '#ffffff', '#ff7a59', '#7aa8ff', '#c58bff', '#5be0a8'];

/** Touch targets: Standard ≥ 44pt, Large ≥ 56pt. */
export const touchSizes = { standard: 44, large: 56 };
