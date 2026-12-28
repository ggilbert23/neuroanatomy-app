import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildAtlas,
  catchesClicks,
  highlightMeshes,
  layerOf,
  modelEntry,
  searchStructures,
  structureForMesh,
} from '../src/atlas';
import type { ClinicalFile, ModelFile, StructureFile } from '../src/types';
import { slicePlane } from '../src/viewer';
import { type Action, appearance, createReducer, initialState } from '../src/viewState';
import { Vector3 } from 'three';

const read = <T>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8')) as T;
const list = read<StructureFile>('structures');
const models = read<ModelFile>('models');
const clinical = read<ClinicalFile>('clinical_content');
const atlas = buildAtlas(list, models, clinical);
const reduce = createReducer(atlas);
const run = (...actions: Action[]) => actions.reduce(reduce, initialState);
const lookOf = (state = initialState, mesh: string) => appearance(atlas, state).get(mesh)!.look;

/** Mesh names actually present in the model files. */
function meshNamesInFiles(): Set<string> {
  const names = new Set<string>();
  for (const { file } of Object.values(models.packs)) {
    const data = readFileSync(`public/models/${file}`);
    const header = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
    for (const node of header.nodes) if (node.mesh !== undefined) names.add(node.name);
  }
  return names;
}

describe('layers that wrap others', () => {
  it('stay out of the scene until picked, and are see-through then', () => {
    expect(lookOf(initialState, 'arachnoid_mater')).toBe('none');
    const picked = run({ type: 'toggle-layer', layer: 'meninges' }, { type: 'pick', id: 'arachnoid_mater' });
    expect(appearance(atlas, picked).get('arachnoid_mater')).toEqual({ look: 'ghost', selected: true });
  });

  it('let clicks through, unless they are structures in their own right', () => {
    for (const mesh of ['arachnoid_mater', 'subarachnoid_space', 'ambient_cistern__L'])
      expect(catchesClicks(atlas, mesh)).toBe(false);
    for (const mesh of ['circle_of_willis', 'watershed_zone__L', 'secondary_somatosensory_cortex__R', 'pons'])
      expect(catchesClicks(atlas, mesh)).toBe(true);
  });
});

describe('data files', () => {
  it('lists exactly the meshes that are in the model files', () => {
    expect([...meshNamesInFiles()].sort()).toEqual(Object.keys(models.meshes).sort());
  });

  it('names a structure and a layer for every clickable mesh', () => {
    for (const mesh of Object.keys(atlas.meshes)) {
      expect(structureForMesh(atlas, mesh), mesh).toBeDefined();
      expect(layerOf(atlas, mesh), mesh).toBeDefined();
    }
  });

  it('highlights something for every structure except those marked missing', () => {
    for (const { id } of atlas.structures) {
      const missing = modelEntry(atlas, id).status === 'missing';
      expect(highlightMeshes(atlas, id).length === 0, id).toBe(missing);
    }
  });

  it('keys every clinical entry to a known structure and known sources', () => {
    for (const [id, entry] of Object.entries(clinical.entries)) {
      expect(atlas.byId.has(id), id).toBe(true);
      const keys = [...(entry.sources ?? []), ...(entry.correlates ?? []).flatMap((c) => c.sources ?? [])];
      for (const key of keys) expect(clinical.sources[key], `${id}: ${key}`).toBeDefined();
    }
  });

  it('ships every license file the credits link to', () => {
    const credits = readFileSync('src/components/CreditsDialog.tsx', 'utf8');
    for (const [, file] of credits.matchAll(/'\.\/(licenses\/[^']+)'/g)) {
      expect(existsSync(`public/${file}`), file).toBe(true);
    }
  });
});

describe('search', () => {
  const first = (query: string) => searchStructures(atlas.structures, query)[0]?.id;

  it('puts the exact structure first', () => {
    expect(first('putamen')).toBe('putamen');
    expect(first('hippocampus')).toBe('hippocampus');
    expect(first('middle cerebral artery')).toBe('middle_cerebral_artery');
  });

  it('finds synonyms', () => {
    const { id, synonyms } = atlas.structures.find((s) => s.synonyms.length > 0)!;
    expect(searchStructures(atlas.structures, synonyms[0]).map((s) => s.id)).toContain(id);
  });
});

describe('viewing tools', () => {
  it('reveals a picked structure whose layer is off, and fades the rest', () => {
    expect(lookOf(initialState, 'basilar_artery')).toBe('none');
    const state = run({ type: 'pick', id: 'basilar_artery' });
    expect(lookOf(state, 'basilar_artery')).toBe('solid');
    expect(lookOf(state, 'insula__L')).toBe('ghost');
  });

  it('hides only the clicked side, and undo brings it back', () => {
    const hidden = run({ type: 'click-mesh', mesh: 'insula__L', id: 'insula' }, { type: 'hide' });
    expect(lookOf(hidden, 'insula__L')).toBe('none');
    expect(lookOf(hidden, 'insula__R')).toBe('solid');
    expect(lookOf(reduce(hidden, { type: 'undo' }), 'insula__L')).toBe('solid');
  });

  it('isolates the selection, then leaves isolation when another structure is picked', () => {
    const isolated = run({ type: 'pick', id: 'putamen' }, { type: 'isolate' });
    expect(lookOf(isolated, 'putamen__L')).toBe('solid');
    expect(lookOf(isolated, 'insula__L')).toBe('none');
    const next = reduce(isolated, { type: 'pick', id: 'insula' });
    expect(lookOf(next, 'insula__L')).toBe('solid');
    expect(lookOf(next, 'putamen__L')).toBe('ghost');
  });

  it('dissects one clicked piece at a time, with undo and put all back', () => {
    const start = run({ type: 'pick', id: 'putamen' }, { type: 'toggle-dissect' });
    expect(lookOf(start, 'insula__L')).toBe('solid');
    const one = reduce(start, { type: 'remove-mesh', mesh: 'insula__L' });
    const two = reduce(one, { type: 'remove-mesh', mesh: 'claustrum__L' });
    expect([lookOf(two, 'insula__L'), lookOf(two, 'claustrum__L')]).toEqual(['none', 'none']);
    expect(lookOf(two, 'insula__R')).toBe('solid');
    expect(appearance(atlas, two).get('putamen__L')!.selected).toBe(true);
    expect(lookOf(reduce(two, { type: 'undo' }), 'claustrum__L')).toBe('solid');
    expect(lookOf(reduce(two, { type: 'restore-hidden' }), 'insula__L')).toBe('solid');
  });

  it('removes pieces while isolated', () => {
    const state = run(
      { type: 'pick', id: 'putamen' },
      { type: 'isolate' },
      { type: 'remove-mesh', mesh: 'putamen__L' },
    );
    expect([lookOf(state, 'putamen__L'), lookOf(state, 'putamen__R')]).toEqual(['none', 'solid']);
  });

  it('turns transparency on and off', () => {
    const faded = run({ type: 'click-mesh', mesh: 'insula__L', id: 'insula' }, { type: 'fade' });
    expect(lookOf(faded, 'insula__L')).toBe('ghost');
    expect(lookOf(reduce(faded, { type: 'fade' }), 'insula__L')).toBe('solid');
  });

  it('shows a picked structure that had been hidden', () => {
    const state = run(
      { type: 'click-mesh', mesh: 'insula__L', id: 'insula' },
      { type: 'hide' },
      { type: 'pick', id: 'insula' },
    );
    expect(lookOf(state, 'insula__L')).toBe('solid');
  });

  it('highlights one side when asked', () => {
    const state = run({ type: 'pick', id: 'putamen' }, { type: 'side', side: 'left' });
    const looks = appearance(atlas, state);
    expect(looks.get('putamen__L')!.selected).toBe(true);
    expect(looks.get('putamen__R')!.selected).toBe(false);
  });
});

describe('slicing', () => {
  const keeps = (plane: ReturnType<typeof slicePlane>, x: number, y: number, z: number) =>
    plane.distanceToPoint(new Vector3(x, y, z)) >= 0;

  it('keeps the side behind the cut', () => {
    const axial = slicePlane({ axis: 'axial', position: 0.01, flipped: false });
    expect([keeps(axial, 0, 0, 0), keeps(axial, 0, 0.02, 0)]).toEqual([true, false]);
    const coronal = slicePlane({ axis: 'coronal', position: 0.01, flipped: false });
    expect([keeps(coronal, 0, 0, 0.02), keeps(coronal, 0, 0, 0)]).toEqual([true, false]);
    const sagittal = slicePlane({ axis: 'sagittal', position: 0, flipped: true });
    expect([keeps(sagittal, 0.02, 0, 0), keeps(sagittal, -0.02, 0, 0)]).toEqual([true, false]);
  });
});
