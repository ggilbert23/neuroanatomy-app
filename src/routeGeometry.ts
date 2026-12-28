import { Vector3 } from 'three';
import type { Atlas } from './atlas';
import { type Hemisphere, type Level, type Stop, type TraceStep, stopMeshes, stopSides } from './trace';

/** Welded vertices of a mesh in world space, with their neighbors. */
export interface Surface {
  points: Vector3[];
  neighbors: number[][];
  /** Which loose piece each point belongs to. Set by bridgeGaps. */
  pieceOf?: Int32Array;
}

export interface RouteLine {
  step: number;
  points: Vector3[];
}

export interface RouteMarker {
  /** More than one when steps meet at the same spot. */
  steps: number[];
  point: Vector3;
}

export interface Route {
  lines: RouteLine[];
  markers: RouteMarker[];
}

/** Heights in the straight spinal cord model, in metres. */
const LEVEL_HEIGHT: Record<Level, number> = {
  cervical: -0.13,
  upper_thoracic: -0.19,
  thoracic: -0.34,
  lumbar: -0.48,
};

/**
 * Where a structure without its own model roughly sits inside its larger one.
 * across: 0 = midline, 1 = lateral edge. up: 0 = bottom, 1 = top. back: 0 =
 * front, 1 = back. These place the schematic line and are not measurements.
 */
const SPOTS: Record<string, { across?: number; up?: number; back?: number; near?: string }> = {
  midbrain: { across: 0.55, up: 0.5, back: 0.55 },
  pons: { across: 0.4, up: 0.5, back: 0.75 },
  medulla: { across: 0.55, up: 0.4, back: 0.6 },
  olfactory_bulb: { up: 0.93, back: 0.2 },
  gracile_nucleus: { across: 0.15, up: 0.35, back: 0.85 },
  accessory_cuneate_nucleus: { across: 0.5, up: 0.45, back: 0.8 },
  internal_arcuate_fibers: { across: 0, up: 0.35, back: 0.55 },
  pyramidal_decussation: { across: 0, up: 0.1, back: 0.3 },
  gigantocellular_nucleus: { across: 0.2, up: 0.7, back: 0.55 },
  nucleus_raphe_magnus: { across: 0, up: 0.92, back: 0.6 },
  solitary_tract: { across: 0.3, up: 0.7, back: 0.8 },
  spinal_trigeminal_nucleus: { across: 0.55, up: 0.4, back: 0.65 },
  spinal_trigeminal_tract: { across: 0.6, up: 0.65, back: 0.65 },
  pprf: { across: 0.08, up: 0.45, back: 0.8 },
  superior_olivary_nucleus: { across: 0.3, up: 0.2, back: 0.6 },
  trigeminal_motor_nucleus: { across: 0.3, up: 0.55, back: 0.75 },
  trigeminal_principal_nucleus: { across: 0.4, up: 0.55, back: 0.75 },
  mesencephalic_trigeminal_nucleus: { across: 0.2, up: 0.5, back: 0.7 },
  dorsal_tegmental_decussation: { across: 0, up: 0.5, back: 0.55 },
  ventral_tegmental_decussation: { across: 0, up: 0.5, back: 0.4 },
  superior_cerebellar_decussation: { across: 0, up: 0.15, back: 0.5 },
  rimlf: { across: 0.1, up: 0.92, back: 0.5 },
  anterior_white_commissure: { across: 0, back: 0.45 },
  lissauer_tract: { across: 0.5, back: 0.85 },
  spinal_border_cells: { across: 0.5, back: 0.35 },
  internal_capsule_anterior_limb: { up: 0.5, back: 0.15 },
  internal_capsule_posterior_limb: { up: 0.5, back: 0.65 },
  internal_capsule_sublenticular: { up: 0.25, back: 0.8 },
  superior_cervical_ganglion: { up: 0.98 },
  trigeminal_ganglion: { near: 'cn5_v1_ophthalmic' },
  geniculate_ganglion: { near: 'cochlea' },
  glossopharyngeal_ganglia: { up: 0.85 },
};

export function weld(positions: Vector3[], index: ArrayLike<number>): Surface {
  const ids = new Map<string, number>();
  const points: Vector3[] = [];
  const map = positions.map((p) => {
    const key = `${Math.round(p.x * 2e4)},${Math.round(p.y * 2e4)},${Math.round(p.z * 2e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = points.length;
      ids.set(key, id);
      points.push(p);
    }
    return id;
  });
  const sets = points.map(() => new Set<number>());
  for (let i = 0; i < index.length; i += 3) {
    const triangle = [map[index[i]], map[index[i + 1]], map[index[i + 2]]];
    for (const a of triangle) for (const b of triangle) if (a !== b) sets[a].add(b);
  }
  return { points, neighbors: sets.map((set) => [...set]) };
}

function nearestIndex(points: Vector3[], target: Vector3, allowed?: (i: number) => boolean): number {
  let best = -1;
  let distance = Infinity;
  points.forEach((point, i) => {
    const d = point.distanceToSquared(target);
    if (d < distance && (!allowed || allowed(i))) {
      best = i;
      distance = d;
    }
  });
  return best;
}

const mean = (points: Vector3[]) =>
  points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);

/** Some nerve models come in loose pieces. Joins each to its nearest neighbor, so a line can run on. */
export function bridgeGaps(surface: Surface) {
  const { points, neighbors } = surface;
  const groupOf = new Int32Array(points.length).fill(-1);
  const groups: number[][] = [];
  for (let seed = 0; seed < points.length; seed++) {
    if (groupOf[seed] !== -1) continue;
    const group = [seed];
    groupOf[seed] = groups.length;
    for (const vertex of group) {
      for (const next of neighbors[vertex]) {
        if (groupOf[next] !== -1) continue;
        groupOf[next] = groups.length;
        group.push(next);
      }
    }
    groups.push(group);
  }
  surface.pieceOf = groupOf;
  if (groups.length < 2) return;
  const sample = (group: number[]) => {
    const every = Math.ceil(group.length / 400);
    return group.filter((_, i) => i % every === 0);
  };
  const [largest, ...rest] = groups.map(sample).sort((a, b) => b.length - a.length);
  // For each loose piece, the closest pair of points that ties it to what is already joined.
  const waiting = rest.map((group) => ({ group, from: -1, to: -1, distance: Infinity }));
  let added = largest;
  while (waiting.length) {
    for (const piece of waiting) {
      for (const from of piece.group) {
        for (const to of added) {
          const distance = points[from].distanceToSquared(points[to]);
          if (distance < piece.distance) Object.assign(piece, { from, to, distance });
        }
      }
    }
    const next = waiting.reduce((a, b) => (b.distance < a.distance ? b : a));
    waiting.splice(waiting.indexOf(next), 1);
    neighbors[next.from].push(next.to);
    neighbors[next.to].push(next.from);
    added = next.group;
  }
}

/**
 * Shortest way along the surface, so the line follows the bend of a tract.
 * Without a goal it runs to the far end, of only the piece it starts on if asked.
 */
function walk(surface: Surface, from: Vector3, to: Vector3 | null, withinPiece = false): Vector3[] {
  const { points, neighbors, pieceOf } = surface;
  const start = nearestIndex(points, from);
  const cost = new Float64Array(points.length).fill(Infinity);
  const previous = new Int32Array(points.length).fill(-1);
  cost[start] = 0;
  // A small binary heap of [cost, vertex].
  const heap: [number, number][] = [[0, start]];
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const left = 2 * i + 1;
        let small = i;
        if (left < heap.length && heap[left][0] < heap[small][0]) small = left;
        if (left + 1 < heap.length && heap[left + 1][0] < heap[small][0]) small = left + 1;
        if (small === i) break;
        [heap[i], heap[small]] = [heap[small], heap[i]];
        i = small;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, vertex] = pop();
    if (d > cost[vertex]) continue;
    for (const next of neighbors[vertex]) {
      if (withinPiece && pieceOf && pieceOf[next] !== pieceOf[start]) continue;
      const total = d + points[vertex].distanceTo(points[next]);
      if (total >= cost[next]) continue;
      cost[next] = total;
      previous[next] = vertex;
      heap.push([total, next]);
      for (let i = heap.length - 1; i > 0;) {
        const parent = (i - 1) >> 1;
        if (heap[parent][0] <= heap[i][0]) break;
        [heap[i], heap[parent]] = [heap[parent], heap[i]];
        i = parent;
      }
    }
  }
  const reachable = (i: number) => cost[i] < Infinity;
  let end = start;
  if (to) end = nearestIndex(points, to, reachable);
  else cost.forEach((c, i) => c < Infinity && c > cost[end] && (end = i));
  const path: Vector3[] = [];
  for (let i = end; i !== -1; i = previous[i]) path.unshift(points[i]);
  return smooth(path);
}

function smooth(path: Vector3[]): Vector3[] {
  if (path.length < 3) return path.map((p) => p.clone());
  let result = path;
  for (let round = 0; round < 6; round++) {
    result = result.map((p, i) =>
      i === 0 || i === result.length - 1
        ? p.clone()
        : p
            .clone()
            .multiplyScalar(2)
            .add(result[i - 1])
            .add(result[i + 1])
            .divideScalar(4),
    );
  }
  const thinned = [result[0]];
  for (const p of result.slice(1, -1)) if (p.distanceTo(thinned.at(-1)!) > 0.002) thinned.push(p);
  return [...thinned, result.at(-1)!];
}

export class RouteBuilder {
  private readonly surfaces = new Map<string, Surface>();

  constructor(
    private readonly atlas: Atlas,
    private readonly load: (mesh: string) => Surface | null,
  ) {}

  private surface(meshes: string[]): Surface | null {
    const key = meshes.join();
    let surface = this.surfaces.get(key);
    if (!surface) {
      surface = { points: [], neighbors: [] };
      for (const mesh of meshes) {
        const part = this.load(mesh);
        if (!part) continue;
        const offset = surface.points.length;
        for (const p of part.points) surface.points.push(p);
        for (const list of part.neighbors) surface.neighbors.push(list.map((i) => i + offset));
      }
      bridgeGaps(surface);
      if (surface.points.length) this.surfaces.set(key, surface);
    }
    return surface.points.length ? surface : null;
  }

  /** The surface a line follows: the first piece of a group, the whole of anything else. */
  private surfaceOf(stop: Stop, side: Hemisphere | 'midline'): Surface | null {
    const meshes = stopMeshes(this.atlas, stop, side);
    if (!meshes.length) return null;
    const { id } = this.atlas.meshes[meshes[0]];
    return this.surface(meshes.filter((name) => this.atlas.meshes[name].id === id));
  }

  private fixedPoint(stop: Stop, side: Hemisphere | 'midline'): Vector3 | null {
    const surface = this.surfaceOf(stop, side);
    if (!surface) return null;
    const sign = side === 'left' ? -1 : side === 'right' ? 1 : 0;
    const isMidlineMesh = stopMeshes(this.atlas, stop, side).some(
      (m) => this.atlas.meshes[m].side === 'midline',
    );
    let { points } = surface;
    const spot = SPOTS[stop.id];

    if (spot?.near && side !== 'midline') {
      const other = this.surface(
        (this.atlas.meshNamesById.get(spot.near) ?? []).filter((m) => this.atlas.meshes[m].side === side),
      );
      if (other) {
        const middle = mean(other.points);
        const facing = other.points[nearestIndex(other.points, points[nearestIndex(points, middle)])];
        return points[nearestIndex(points, facing)].clone();
      }
    }

    const heights = points.map((p) => p.y);
    const low = heights.reduce((a, b) => Math.min(a, b));
    const high = heights.reduce((a, b) => Math.max(a, b));
    let height: number | null = null;
    if (stop.level) height = LEVEL_HEIGHT[stop.level];
    else if (spot?.up !== undefined) height = low + spot.up * (high - low);
    if (height !== null) {
      const h = height;
      const closest = points.reduce((a, b) => (Math.abs(b.y - h) < Math.abs(a.y - h) ? b : a));
      points = points.filter((p) => Math.abs(p.y - closest.y) < 0.003);
    }

    if (spot && (spot.back !== undefined || spot.across !== undefined)) {
      const center = mean(points);
      const depths = points.map((p) => p.z);
      const front = Math.min(...depths);
      const z = spot.back === undefined ? center.z : front + spot.back * (Math.max(...depths) - front);
      let x = center.x;
      if (isMidlineMesh) x = sign * (spot.across ?? 0) * Math.max(...points.map((p) => Math.abs(p.x)));
      return new Vector3(x, center.y, z);
    }

    // A midline model has both sides in one piece.
    if (isMidlineMesh && sign) points = points.filter((p) => p.x * sign > 0);
    const center = mean(points);
    if (side === 'midline') return center.setX(0);
    return stop.level ? center : points[nearestIndex(points, center)].clone();
  }

  /** Where the line should head for: a set spot, or the closest part of the next piece. */
  private headingFor(stop: Stop | undefined, side: Hemisphere | 'midline', from: Vector3): Vector3 | null {
    if (!stop) return null;
    const sides = [side, 'left', 'right', 'midline'] as const;
    for (const s of sides) {
      const surface = this.surfaceOf(stop, s);
      if (!surface) continue;
      if (stop.mode === 'point' && (stop.level || SPOTS[stop.id])) return this.fixedPoint(stop, s);
      return surface.points[nearestIndex(surface.points, from)];
    }
    return null;
  }

  build(steps: TraceStep[], start: Hemisphere): Route {
    const lines: RouteLine[] = [];
    const markers: RouteMarker[] = [];
    const flat = steps.flatMap((step, index) =>
      step.stops
        .filter((stop) => stop.mode !== 'show')
        .map((stop) => ({
          stop,
          index,
          drawable: stopSides(stop.side, start).every((side) => this.surfaceOf(stop, side)),
        })),
    );
    const drawn = flat.filter((item) => item.drawable);
    const mark = (index: number, point: Vector3) => {
      if (markers.some((m) => m.steps.includes(index) && sideOf(m.point) === sideOf(point))) return;
      const same = markers.find((m) => m.point.distanceTo(point) < 5e-4);
      if (same) same.steps.push(index);
      else markers.push({ steps: [index], point });
    };
    let current = new Map<Hemisphere | 'midline', Vector3>();

    drawn.forEach(({ stop, index }, i) => {
      const next = drawn.slice(i + 1).find((item) => item.stop.mode !== 'branch')?.stop;
      const arrived = new Map<Hemisphere | 'midline', Vector3>();
      for (const side of stopSides(stop.side, start)) {
        // Stay on the same side if already there. Otherwise come across from wherever the signal is.
        const sources = current.has(side) ? [current.get(side)!] : [...current.values()];
        const surface = this.surfaceOf(stop, side)!;
        let points: Vector3[];
        if (stop.mode === 'path' || stop.mode === 'branch') {
          let from = sources[0];
          if (!from) {
            // Nothing before it: begin at the end farthest from where the line is going.
            const goal = this.headingFor(next, side, mean(surface.points)) ?? mean(surface.points);
            from = surface.points.reduce((a, b) => (b.distanceTo(goal) > a.distanceTo(goal) ? b : a));
          }
          const heading = stop.mode === 'branch' ? null : this.headingFor(next, side, from);
          // After a stop at one cord level the line leaves through that level's root only.
          const oneRoot = !heading && steps[index].stops.some((s) => s.level);
          points = walk(surface, from, heading, oneRoot);
        } else if (stop.mode === 'touch' && sources[0]) {
          points = [surface.points[nearestIndex(surface.points, sources[0])].clone()];
        } else {
          points = [this.fixedPoint(stop, side)!];
        }
        if (!sources.length && points.length > 1) lines.push({ step: index, points });
        for (const source of sources) {
          const line = [source, ...points];
          const length = line.reduce((sum, p, k) => (k ? sum + p.distanceTo(line[k - 1]) : 0), 0);
          if (length > 1e-4) lines.push({ step: index, points: line });
        }
        // The marker sits at the cell body, even when the line reaches the step along a nerve first.
        const place = steps[index].stops.find((s) => s.mode === 'point' && drawn.some((d) => d.stop === s));
        if (!place || place === stop) mark(index, points[0]);
        arrived.set(side, points.at(-1)!);
      }
      if (stop.mode !== 'branch') current = arrived;
    });
    return { lines, markers };
  }
}

const sideOf = (point: Vector3) => Math.sign(Math.round(point.x * 1e4));
