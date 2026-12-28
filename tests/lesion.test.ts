import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAtlas } from '../src/atlas';
import { lesionLook, lesionPathways, lesions, undivided, unplaced } from '../src/lesion';
import reviewed from '../src/syndromes.json';
import { traceLook, traceSteps } from '../src/trace';
import type { ClinicalFile, ModelFile, StructureFile } from '../src/types';

const read = <T>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8')) as T;
const atlas = buildAtlas(
  read<StructureFile>('structures'),
  read<ModelFile>('models'),
  read<ClinicalFile>('clinical_content'),
);

describe('lesions', () => {
  it('shows only syndromes the reviewer cleared, and all of those that are placed', () => {
    const cleared = reviewed.syndromes
      .filter((s) => s.signs_safe && !s.model_issue_to_fix_first)
      .map((s) => s.name);
    expect(cleared).toEqual(expect.arrayContaining(lesions.map((l) => l.name)));
    // A newly cleared syndrome needs an entry in src/lesions.json.
    expect(unplaced).toEqual([]);
  });

  it('traces each pathway through the damaged piece, not its healthy twin', () => {
    for (const lesion of lesions.filter((l) => l.oneSided)) {
      const damaged = [...lesionLook(atlas, lesion, 'left').solid].filter(
        (mesh) => atlas.meshes[mesh].side === 'left',
      );
      for (const { id, start } of lesionPathways(lesion, 'left')) {
        const stops = traceSteps(atlas.tracts.get(id)!).flatMap((step) => step.stops);
        const hits = (from: 'left' | 'right') => {
          const { solid, tint } = traceLook(atlas, stops, from);
          return damaged.filter((mesh) => solid.has(mesh) || tint.has(mesh)).length;
        };
        if (hits('left') + hits('right') > 0) expect(hits(start), `${lesion.name}: ${id}`).toBeGreaterThan(0);
      }
    }
  });

  it('starts the Brown-Sequard pathways on the sides that run through the cut half', () => {
    const lesion = lesions.find((l) => l.name === 'Brown-Sequard')!;
    expect(lesionPathways(lesion, 'left')).toEqual([
      { id: 'lateral_corticospinal_tract', start: 'right' },
      { id: 'dcml_pathway', start: 'left' },
      { id: 'lateral_spinothalamic_tract', start: 'right' },
    ]);
  });

  it.each(lesions.map((lesion) => [lesion.name, lesion] as const))(
    '%s is placed and has signs',
    (_, lesion) => {
      const ids = [
        ...lesion.damaged,
        ...(lesion.within ?? []),
        ...lesionPathways(lesion, 'left').map((p) => p.id),
      ];
      for (const id of ids) expect(atlas.byId.has(id), id).toBe(true);
      for (const { id } of lesionPathways(lesion, 'left')) expect(atlas.tracts.has(id), id).toBe(true);
      if (lesion.details) {
        const [id, title] = lesion.details;
        expect(atlas.clinical[id]?.correlates?.map((c) => c.title)).toContain(title);
      }
      expect(lesion.signs.length + lesion.oppositeSigns.length > 0 || lesion.details !== undefined).toBe(
        true,
      );
      if (!lesion.oneSided) expect(lesion.oppositeSigns).toEqual([]);

      const left = lesionLook(atlas, lesion, 'left');
      const right = lesionLook(atlas, lesion, 'right');
      expect(left.solid.size).toBeGreaterThan(0);
      const sides = new Set([...left.solid].map((mesh) => atlas.meshes[mesh].side));
      if (lesion.oneSided) {
        expect(sides.has('right')).toBe(false);
        // Either the two sides differ, or the panel explains that the piece is undivided.
        const same = [...left.solid].sort().join() === [...right.solid].sort().join();
        expect(undivided(atlas, lesion, left).length > 0).toBe(sides.has('midline'));
        if (same) expect(sides.has('midline')).toBe(true);
      }
    },
  );
});
