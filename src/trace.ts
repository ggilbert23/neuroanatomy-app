import { type Atlas, highlightMeshes, modelEntry, onSide } from './atlas';
import routes from './routes.json';
import type { TractDetail } from './types';

/**
 * routes.json orders the pieces of each pathway in tract_details. A step is a
 * neuron ("1", "upper"...), a crossing ("x") or the end. Each stop reads
 * "<side> <id> [@level] [=mesh id] [mode]":
 *   side   S = side where the pathway starts, O = opposite, B = both, M = midline
 *   level  height in the spinal cord
 *   =id    draw and highlight only this part of a very large structure. With the
 *          structure's own id, the line only passes through it
 *   mode   point (default), path = run along it, branch = run along it as a side
 *          branch, touch = nearest spot on it, show = highlight without a line
 */
interface RawStep {
  at: string;
  stops: string[];
  title?: string;
  /** What the drawing leaves out, added to the step's text. */
  note?: string;
}

export type StopSide = 'S' | 'O' | 'B' | 'M';
export type StopMode = 'point' | 'path' | 'branch' | 'touch' | 'show';
export type Hemisphere = 'left' | 'right';
export type Level = 'cervical' | 'upper_thoracic' | 'thoracic' | 'lumbar';

export interface Stop {
  side: StopSide;
  id: string;
  part?: string;
  level?: Level;
  mode: StopMode;
}

export interface TraceStep {
  kind: 'neuron' | 'crossing' | 'end';
  title: string;
  text: string;
  stops: Stop[];
}

const MODES: StopMode[] = ['point', 'path', 'branch', 'touch', 'show'];
const LEVELS: Level[] = ['cervical', 'upper_thoracic', 'thoracic', 'lumbar'];

export function parseStop(text: string): Stop {
  const [side, id, ...options] = text.split(' ');
  if (!['S', 'O', 'B', 'M'].includes(side) || !id) throw new Error(`Bad stop: ${text}`);
  const stop: Stop = { side: side as StopSide, id, mode: 'point' };
  for (const option of options) {
    if (option.startsWith('=')) stop.part = option.slice(1);
    else if (LEVELS.includes(option.slice(1) as Level)) stop.level = option.slice(1) as Level;
    else if (MODES.includes(option as StopMode)) stop.mode = option as StopMode;
    else throw new Error(`Bad stop: ${text}`);
  }
  return stop;
}

export const traceableIds = Object.keys(routes);

const sentence = (...parts: (string | null | undefined)[]) =>
  parts
    .filter(Boolean)
    .map((part) => part!.replace(/\.$/, ''))
    .join('. ')
    .concat('.');

export function traceSteps(tract: TractDetail): TraceStep[] {
  const raw = (routes as Record<string, RawStep[]>)[tract.id] ?? [];
  const { decussation, termination } = tract;
  return raw.map(({ at, stops, title, note }): TraceStep => {
    const parsed = stops.map(parseStop);
    if (at === 'x') {
      const site = decussation.site === 'None' ? null : decussation.site;
      return {
        kind: 'crossing',
        title: title ?? (decussation.crosses === 'partial' ? 'Reaches both sides' : 'Crosses the midline'),
        text: sentence(site, decussation.detail),
        stops: parsed,
      };
    }
    if (at === 'end') return { kind: 'end', title: 'Ends', text: sentence(termination.text), stops: parsed };
    const neuron = tract.neurons.find((n) => String(n.order) === at);
    if (!neuron) throw new Error(`${tract.id} has no neuron ${at}`);
    const number =
      at === 'upper' ? 'Upper motor neuron' : at === 'lower' ? 'Lower motor neuron' : `Neuron ${at}`;
    return {
      kind: 'neuron',
      title: `${number}: ${neuron.cell_body}`,
      text: sentence(neuron.axon_course, note),
      stops: parsed,
    };
  });
}

const opposite = (side: Hemisphere): Hemisphere => (side === 'left' ? 'right' : 'left');

/** The real sides of a stop, given the side where the pathway starts. */
export function stopSides(side: StopSide, start: Hemisphere): (Hemisphere | 'midline')[] {
  if (side === 'M') return ['midline'];
  if (side === 'S') return [start];
  if (side === 'O') return [opposite(start)];
  return ['left', 'right'];
}

/** Meshes of a stop on one side. Midline pieces belong to every side. */
export function stopMeshes(atlas: Atlas, stop: Stop, side: Hemisphere | 'midline'): string[] {
  const names = stop.part ? (atlas.meshNamesById.get(stop.part) ?? []) : highlightMeshes(atlas, stop.id);
  if (side === 'midline') return names;
  return names.filter((name) => {
    const meshSide = atlas.meshes[name].side;
    return meshSide === side || meshSide === 'midline';
  });
}

/** True when the highlighted piece is the structure itself, not a stand-in for it. */
export function isExact(atlas: Atlas, stop: Stop): boolean {
  const { status } = modelEntry(atlas, stop.id);
  return !stop.part && (status === 'own_model' || status === 'highlight_group');
}

/** True for a pathway shown by several structures that do not all stay on one side. */
export function switchesSides(atlas: Atlas, id: string): boolean {
  const crosses = atlas.tracts.get(id)?.decussation.crosses;
  return modelEntry(atlas, id).status === 'highlight_group' && crosses !== undefined && crosses !== 'no';
}

/**
 * The pieces of a selected structure on one side. For a pathway that crosses,
 * the side is where it starts, and pieces past the crossing are on the other.
 */
export function selectionOnSide(
  atlas: Atlas,
  id: string,
  names: string[],
  side: Hemisphere | 'both',
): string[] {
  const tract = atlas.tracts.get(id);
  if (side === 'both' || !tract || !switchesSides(atlas, id)) return onSide(atlas, names, side);
  const stops = traceSteps(tract).flatMap((step) => step.stops);
  const onRoute = traceLook(atlas, stops, side);
  const all = traceLook(atlas, stops, 'left');
  const mirrored = traceLook(atlas, stops, 'right');
  const known = (name: string) =>
    [all, mirrored].some(({ solid, tint }) => solid.has(name) || tint.has(name));
  // A piece the route does not place is lit on both sides, which claims no side for it.
  return names.filter((name) => onRoute.solid.has(name) || onRoute.tint.has(name) || !known(name));
}

export interface TraceLook {
  /** The step's own structures. */
  solid: ReadonlySet<string>;
  /** Larger structures that stand in for a step without its own model. */
  tint: ReadonlySet<string>;
}

export function traceLook(atlas: Atlas, stops: Stop[], start: Hemisphere): TraceLook {
  const solid = new Set<string>();
  const tint = new Set<string>();
  for (const stop of stops) {
    for (const side of stopSides(stop.side, start)) {
      for (const mesh of stopMeshes(atlas, stop, side)) (isExact(atlas, stop) ? solid : tint).add(mesh);
    }
  }
  for (const mesh of solid) tint.delete(mesh);
  return { solid, tint };
}
