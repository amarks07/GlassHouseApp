/** Quick color presets shared by light tiles and the light sheet. */
export const LIGHT_PRESETS: { color: string; data: Record<string, unknown>; label: string }[] = [
  { color: '#ffd6a0', data: { color_temp_kelvin: 2700 }, label: 'Warm' },
  { color: '#ffffff', data: { color_temp_kelvin: 4500 }, label: 'Neutral' },
  { color: '#ff7a59', data: { hs_color: [12, 65] }, label: 'Coral' },
  { color: '#7aa8ff', data: { hs_color: [218, 52] }, label: 'Blue' },
  { color: '#c58bff', data: { hs_color: [275, 45] }, label: 'Lavender' },
  { color: '#5be0a8', data: { hs_color: [155, 60] }, label: 'Mint' },
];
