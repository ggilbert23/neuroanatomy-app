import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildAtlas, modelEntry } from '../src/atlas';
import { RouteBuilder, weld } from '../src/routeGeometry';
import routes from '../src/routes.json';
import { isExact, parseStop, stopMeshes, stopSides, traceLook, traceSteps, traceableIds } from '../src/trace';
import type { ClinicalFile, ModelFile, StructureFile } from '../src/types';
import { selectedMeshes, traceAppearance } from '../src/viewState';

const read = <T>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8')) as T;
const atlas = buildAtlas(
  read<StructureFile>('structures'),
  read<ModelFile>('models'),
  read<ClinicalFile>('clinical_content'),
);
const tracts = [...atlas.tracts.values()];

describe('pathway routes', () => {
  it('has a route for every pathway', () => {
    expect([...traceableIds].sort()).toEqual([...atlas.tracts.keys()].sort());
  });

  it.each(tracts.map((tract) => [tract.id, tract] as const))('%s follows its source data', (id, tract) => {
    const raw = (routes as Record<string, { at: string }[]>)[id].map((step) => step.at);
    expect(raw.filter((at) => at !== 'x' && at !== 'end')).toEqual(tract.neurons.map((n) => String(n.order)));
    expect(raw.filter((at) => at === 'end').length).toBeLessThanOrEqual(1);

    const steps = traceSteps(tract);
    const stops = steps.flatMap((step) => step.stops);
    const crossings = steps.filter((step) => step.kind === 'crossing').length;
    if (tract.decussation.crosses === 'no') {
      expect(crossings).toBe(0);
      expect(stops.every((stop) => stop.side === 'S' || stop.side === 'M')).toBe(true);
    }
    if (tract.decussation.crosses === 'yes') expect(stops.some((stop) => stop.side === 'O')).toBe(true);

    for (const step of steps) expect(step.text.length, step.title).toBeGreaterThan(3);
    for (const stop of stops) {
      expect(atlas.byId.has(stop.id), stop.id).toBe(true);
      if (stop.part) expect(atlas.meshNamesById.has(stop.part), stop.part).toBe(true);
      for (const side of stopSides(stop.side, 'left')) {
        const missing = modelEntry(atlas, stop.id).status === 'missing';
        expect(stopMeshes(atlas, stop, side).length === 0, `${stop.id} ${side}`).toBe(missing);
      }
    }
  });
});

describe('choosing a side of a crossing pathway', () => {
  const lit = (id: string, side: 'left' | 'right') =>
    selectedMeshes(atlas, { id, side, showRelated: false }).sort();

  it('switches side past the decussation', () => {
    expect(lit('dcml_pathway', 'left')).toEqual([
      'fasciculus_cuneatus__L',
      'fasciculus_gracilis__L',
      'medial_lemniscus__R',
      'paracentral_lobule__R',
      'postcentral_gyrus__R',
      'thalamus_vpl__R',
    ]);
    expect(lit('dcml_pathway', 'right')).toContain('medial_lemniscus__L');
  });

  it('keeps an uncrossed pathway and a single piece on the side that was chosen', () => {
    for (const id of ['dorsal_spinocerebellar_tract', 'lateral_corticospinal_tract', 'putamen']) {
      const sides = lit(id, 'left').map((mesh) => atlas.meshes[mesh].side);
      expect(sides, id).toContain('left');
      expect(sides, id).not.toContain('right');
    }
  });
});

describe('tracing view', () => {
  const steps = traceSteps(atlas.tracts.get('dcml_pathway')!);

  it('lights the crossed side after the decussation and follows the starting side', () => {
    const crossing = steps.find((step) => step.kind === 'crossing')!;
    const lit = (start: 'left' | 'right') =>
      [...traceLook(atlas, crossing.stops, start).solid].map((mesh) => atlas.meshes[mesh].side);
    expect(new Set(lit('left'))).toEqual(new Set(['right']));
    expect(new Set(lit('right'))).toEqual(new Set(['left']));
  });

  it('shows stand-ins see-through', () => {
    const crossing = steps.find((step) => step.kind === 'crossing')!;
    const arcuate = crossing.stops.find((stop) => stop.id === 'internal_arcuate_fibers')!;
    expect(isExact(atlas, arcuate)).toBe(false);
    const looks = traceAppearance(atlas, traceLook(atlas, [arcuate], 'left'));
    expect(looks.get('medulla')).toMatchObject({ look: 'ghost', selected: true });
  });
});

describe('route line', () => {
  it('runs along a bent piece instead of cutting through', () => {
    // An L-shaped strip: down the y axis, then along x.
    const corners = [
      [0, 4],
      [0, 3],
      [0, 2],
      [0, 1],
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
    ].flatMap(([x, y]) => [new Vector3(x / 100, y / 100, 0), new Vector3(x / 100, y / 100, 0.001)]);
    const index: number[] = [];
    for (let i = 0; i + 3 < corners.length; i += 2) index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    const strip = weld(corners, index);
    const builder = new RouteBuilder(atlas, () => strip);
    const step = {
      kind: 'neuron' as const,
      title: '',
      text: '',
      stops: [{ side: 'S' as const, id: 'dorsal_spinocerebellar_tract', mode: 'path' as const }],
    };
    const { lines } = builder.build([step], 'left');
    const length = lines[0].points.reduce((sum, p, i, all) => (i ? sum + p.distanceTo(all[i - 1]) : 0), 0);
    expect(length).toBeGreaterThan(0.03);
  });

  it('leaves the cord through the root at its own level only', () => {
    // Two loose roots, 5 cm apart. The model joins them into one mesh.
    const root = (y: number) => [
      new Vector3(0, y, 0),
      new Vector3(0, y, 0.001),
      new Vector3(0.01, y - 0.01, 0),
      new Vector3(0.01, y - 0.01, 0.001),
    ];
    const roots = weld([...root(-0.48), ...root(-0.43)], [0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6]);
    const builder = new RouteBuilder(atlas, () => roots);
    const stops = ['S ventral_horn @lumbar', 'S ventral_root path'].map(parseStop);
    const { lines } = builder.build([{ kind: 'neuron', title: '', text: '', stops }], 'left');
    const heights = lines.flatMap((line) => line.points.map((p) => p.y));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.02);
  });
});
