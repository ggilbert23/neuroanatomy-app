import { Color } from 'three';
import type { LayerId } from './atlas';

/** Hue range (degrees, may pass 360), saturation and lightness for each layer. */
const RANGES: Record<LayerId, { hue: [number, number]; sat: number; light: [number, number] }> = {
  cortex: { hue: [2, 34], sat: 0.42, light: [0.62, 0.76] },
  deep: { hue: [250, 345], sat: 0.42, light: [0.55, 0.72] },
  ventricles: { hue: [196, 212], sat: 0.6, light: [0.6, 0.68] },
  cerebellum: { hue: [18, 36], sat: 0.48, light: [0.48, 0.64] },
  brainstem: { hue: [28, 50], sat: 0.52, light: [0.66, 0.78] },
  nerves: { hue: [42, 54], sat: 0.85, light: [0.52, 0.64] },
  arteries: { hue: [352, 366], sat: 0.72, light: [0.44, 0.56] },
  veins: { hue: [218, 234], sat: 0.55, light: [0.48, 0.62] },
  tracts: { hue: [185, 420], sat: 0.55, light: [0.6, 0.72] },
  cord: { hue: [250, 420], sat: 0.4, light: [0.66, 0.78] },
  senses: { hue: [20, 45], sat: 0.25, light: [0.78, 0.88] },
  meninges: { hue: [255, 270], sat: 0.1, light: [0.6, 0.68] },
};

/** Selected structures are green. No layer above uses green, so it always stands out. */
export const SELECTED = new Color('#2fe06b');

/** The damaged piece in lesion mode. Arteries and veins are off there, so red is free. */
export const DAMAGED = new Color('#ff3b30');
/** A larger piece shown around the damaged one, for orientation. */
export const AROUND = new Color('#cfd8ea');

function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  value ^= value >>> 13;
  value = Math.imul(value, 0x5bd1e995);
  return (value ^ (value >>> 15)) >>> 0;
}

/** The same structure always gets the same color, on both sides. */
export function structureColor(id: string, layer: LayerId): Color {
  const { hue, sat, light } = RANGES[layer];
  const seed = hash(id);
  const a = (seed % 1000) / 1000;
  const b = (Math.floor(seed / 1000) % 1000) / 1000;
  const degrees = (hue[0] + a * (hue[1] - hue[0])) % 360;
  return new Color().setHSL(degrees / 360, sat, light[0] + b * (light[1] - light[0]));
}
