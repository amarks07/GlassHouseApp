import { createContext, useContext } from 'react';

/**
 * Size multiplier for text, icons and bubbles inside dashboard tiles. TileShell
 * provides it, so every widget's content is a step bigger than the same text in
 * sheets or settings, without each widget having to scale itself.
 */
export const TILE_CONTENT_SCALE = 1.16;
export const TileContentScale = createContext(1);
export const useTileContentScale = () => useContext(TileContentScale);
