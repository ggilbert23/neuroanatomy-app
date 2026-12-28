import { applyLectures } from './lectures';
import { plain } from './text';
import type {
  ClinicalEntry,
  ClinicalFile,
  CranialNerveDetail,
  LectureFile,
  MeshInfo,
  ModelEntry,
  ModelFile,
  Source,
  Structure,
  StructureFile,
  TractDetail,
} from './types';

export const LAYERS = [
  { id: 'cortex', name: 'Cerebral cortex', swatch: '#d9a08f' },
  { id: 'deep', name: 'Deep brain and limbic', swatch: '#b98ac9' },
  { id: 'ventricles', name: 'Ventricles', swatch: '#6fb7e0' },
  { id: 'cerebellum', name: 'Cerebellum', swatch: '#c98a5e' },
  { id: 'brainstem', name: 'Brainstem', swatch: '#e2c39a' },
  { id: 'nerves', name: 'Cranial nerves', swatch: '#f0c93c' },
  { id: 'arteries', name: 'Arteries', swatch: '#d8323c' },
  { id: 'veins', name: 'Veins and sinuses', swatch: '#3f62c9' },
  { id: 'tracts', name: 'White matter tracts', swatch: '#e58fb4' },
  { id: 'cord', name: 'Spinal cord and roots', swatch: '#cdb3e6' },
  { id: 'senses', name: 'Eye and ear', swatch: '#e9e3dc' },
  { id: 'meninges', name: 'Dura', swatch: '#a9a3b5' },
] as const;

export type LayerId = (typeof LAYERS)[number]['id'];

const LAYER_BY_REGION: Record<string, LayerId> = {
  'Cerebral cortex': 'cortex',
  Diencephalon: 'deep',
  'Limbic system and basal forebrain': 'deep',
  'Basal ganglia': 'deep',
  'White matter of the cerebrum': 'deep',
  'Ventricles and CSF': 'ventricles',
  Cerebellum: 'cerebellum',
  'Cerebellar pathways': 'tracts',
  Midbrain: 'brainstem',
  Pons: 'brainstem',
  Medulla: 'brainstem',
  'Brainstem-wide systems': 'brainstem',
  'Cranial nerves': 'nerves',
  'Autonomic ganglia': 'nerves',
  Arteries: 'arteries',
  'Veins and dural sinuses': 'veins',
  'Spinal cord': 'cord',
  'Ascending spinal tracts': 'cord',
  'Descending tracts': 'cord',
  'Sense organs linked to the pathways': 'senses',
  'Meninges, spaces and cisterns': 'meninges',
};

/**
 * Meshes that cover the same space as finer pieces. They stay out of the
 * scene unless a highlighted structure needs them.
 */
const OVERLAPPING_IDS = new Set([
  'entorhinal_cortex',
  'corpus_callosum',
  'spinal_cord',
  'anterior_thalamic_radiation',
  'superior_thalamic_radiation',
  'posterior_thalamic_radiation',
]);

export interface Atlas {
  lectures: LectureFile[];
  structures: Structure[];
  byId: Map<string, Structure>;
  children: Map<string | null, Structure[]>;
  meshes: Record<string, MeshInfo>;
  models: ModelFile;
  clinical: Record<string, ClinicalEntry>;
  sources: Record<string, Source>;
  tracts: Map<string, TractDetail>;
  nerves: Map<string, CranialNerveDetail>;
  flags: Map<string, string[]>;
  meshNamesById: Map<string, string[]>;
  /** Structures without a model of their own, listed under the piece they sit in. */
  insideOf: Map<string, Structure[]>;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildAtlas(
  baseList: StructureFile,
  baseModels: ModelFile,
  baseClinical: ClinicalFile,
  lectures: LectureFile[] = [],
): Atlas {
  const { list, models, clinical } = applyLectures(
    { list: baseList, models: baseModels, clinical: baseClinical },
    lectures,
  );
  const byId = new Map(list.structures.map((s) => [s.id, s]));
  const children = new Map<string | null, Structure[]>();
  const insideOf = new Map<string, Structure[]>();
  for (const structure of list.structures) {
    push(children, structure.parent, structure);
    const entry = models.structures[structure.id];
    if (entry?.status === 'inside_bigger_model' && typeof entry.show === 'string') {
      push(insideOf, entry.show, structure);
    }
  }

  const meshNamesById = new Map<string, string[]>();
  for (const [name, info] of Object.entries(models.meshes)) push(meshNamesById, info.id, name);

  const flags = new Map<string, string[]>();
  for (const flag of list.review_flags) push(flags, flag.id, flag.issue);

  return {
    lectures,
    structures: list.structures,
    byId,
    children,
    meshes: models.meshes,
    models,
    clinical: clinical.entries,
    // The two files name their sources independently, so clinical keys get a prefix.
    sources: {
      ...list.sources,
      ...Object.fromEntries(
        Object.entries(clinical.sources).map(([key, source]) => [`clinical:${key}`, source]),
      ),
    },
    tracts: new Map(list.tract_details.map((t) => [t.id, t])),
    nerves: new Map(list.cranial_nerve_details.map((n) => [n.id, n])),
    flags,
    meshNamesById,
    insideOf,
  };
}

export function modelEntry(atlas: Atlas, id: string): ModelEntry {
  return atlas.models.structures[id] ?? { status: 'missing' };
}

function meshesOfIds(atlas: Atlas, ids: string[]): string[] {
  return [...new Set(ids.flatMap((id) => atlas.meshNamesById.get(id) ?? []))];
}

/** The meshes to light up when a person picks this structure. */
export function highlightMeshes(atlas: Atlas, id: string): string[] {
  const entry = modelEntry(atlas, id);
  if (entry.status === 'own_model') return entry.meshes ?? [];
  if (!entry.show) return [];
  return meshesOfIds(atlas, typeof entry.show === 'string' ? [entry.show] : entry.show);
}

export function relatedMeshes(atlas: Atlas, id: string): string[] {
  return meshesOfIds(atlas, modelEntry(atlas, id).also_show ?? []);
}

export function onSide(atlas: Atlas, names: string[], side: 'both' | 'left' | 'right'): string[] {
  if (side === 'both') return names;
  return names.filter((name) => {
    const meshSide = atlas.meshes[name].side;
    return meshSide === side || meshSide === 'midline';
  });
}

export function hasTwoSides(atlas: Atlas, names: string[]): boolean {
  const sides = new Set(names.map((name) => atlas.meshes[name].side));
  return sides.has('left') && sides.has('right');
}

/** The list entry a clicked mesh belongs to. "extra_" meshes borrow the closest entry. */
export function structureForMesh(atlas: Atlas, meshName: string): Structure | undefined {
  const { id } = atlas.meshes[meshName];
  const own = atlas.byId.get(id) ?? atlas.byId.get(id.replace(/^extra_/, ''));
  if (own) return own;

  let best: { structure: Structure; size: number } | undefined;
  for (const structure of atlas.structures) {
    const entry = modelEntry(atlas, structure.id);
    const shown = typeof entry.show === 'string' ? [entry.show] : (entry.show ?? []);
    const all = [...shown, ...(entry.also_show ?? [])];
    // An entry that sits inside the piece is a worse name for it than one that is the piece.
    const size = all.length + (entry.status === 'inside_bigger_model' ? 100 : 0);
    if (all.includes(id) && (!best || size < best.size)) best = { structure, size };
  }
  return best?.structure;
}

export function layerOf(atlas: Atlas, meshName: string): LayerId {
  const info = atlas.meshes[meshName];
  if (info.pack === 'cortex') return 'cortex';
  if (info.pack === 'white_matter_tracts' && info.id !== 'middle_cerebellar_peduncle') return 'tracts';
  // Listed under the optic nerve, but it is the front of the optic radiation.
  if (info.id === 'meyer_loop') return 'tracts';
  // Listed with the CSF, but they sit on the outside of the brain.
  if (info.id === 'arachnoid_granulations') return 'meninges';
  const region = atlas.byId.get(info.id)?.region ?? structureForMesh(atlas, meshName)?.region;
  return (region && LAYER_BY_REGION[region]) || 'deep';
}

export function isOverlapping(atlas: Atlas, meshName: string): boolean {
  const { id } = atlas.meshes[meshName];
  return id.startsWith('extra_') || OVERLAPPING_IDS.has(id) || modelEntry(atlas, id).hide_by_default === true;
}

/** Fluid spaces and membranes wrap other pieces, so they stay see-through even when picked. */
export function isSeeThrough(atlas: Atlas, meshName: string): boolean {
  const { id } = atlas.meshes[meshName];
  return modelEntry(atlas, id).hide_by_default === true && !OVERLAPPING_IDS.has(id);
}

/** See-through pieces that are structures in their own right, not a wrapping or a space around others. */
const CLICKABLE_SEE_THROUGH = new Set([
  'circle_of_willis',
  'secondary_somatosensory_cortex',
  'watershed_zone',
]);

/** A membrane around everything would catch every click meant for what lies inside. */
export const catchesClicks = (atlas: Atlas, meshName: string): boolean =>
  !isSeeThrough(atlas, meshName) || CLICKABLE_SEE_THROUGH.has(atlas.meshes[meshName].id);

export const isSchematic = (atlas: Atlas, id: string): boolean =>
  (modelEntry(atlas, id).meshes ?? []).some((mesh) => atlas.meshes[mesh].quality === 'schematic');

export function ancestors(atlas: Atlas, id: string): Structure[] {
  const trail: Structure[] = [];
  let parent = atlas.byId.get(id)?.parent ?? null;
  while (parent) {
    const structure = atlas.byId.get(parent);
    if (!structure) break;
    trail.unshift(structure);
    parent = structure.parent;
  }
  return trail;
}

/** Best matches first: exact name, name start, word start, synonym, then anywhere. */
export function searchStructures(structures: Structure[], query: string): Structure[] {
  const wanted = plain(query);
  if (!wanted) return structures;
  const words = wanted.split(' ');
  const scored: { structure: Structure; score: number }[] = [];
  for (const structure of structures) {
    let score = Infinity;
    [structure.name, ...structure.synonyms].forEach((label, index) => {
      const text = plain(label);
      const penalty = index === 0 ? 0 : 0.5;
      if (text === wanted) score = Math.min(score, penalty);
      else if (text.startsWith(wanted)) score = Math.min(score, 1 + penalty);
      else if (` ${text}`.includes(` ${wanted}`)) score = Math.min(score, 2 + penalty);
      else if (words.every((word) => text.includes(word))) score = Math.min(score, 3 + penalty);
    });
    if (score < Infinity) scored.push({ structure, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.structure.name.length - b.structure.name.length)
    .map((item) => item.structure);
}
