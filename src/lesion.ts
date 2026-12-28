import { type Atlas, onSide, structureForMesh } from './atlas';
import placements from './lesions.json';
import reviewed from './syndromes.json';
import { type Hemisphere, type TraceLook, traceLook } from './trace';

/**
 * syndromes.json is the accuracy reviewer's list: signs and sides confirmed
 * against a source. Nothing outside it is shown. lesions.json only says where
 * each one sits in the model. Both are needed for a syndrome to appear.
 */
interface Reviewed {
  name: string;
  text_entries: string[];
  lesion_side_or_both: string;
  opposite_side: string;
  sources: string[];
  signs_safe: boolean;
  model_issue_to_fix_first: string | null;
}

interface Placement {
  name: string;
  group: string;
  /** False when the lesion sits in the midline or damages both sides. */
  oneSided: boolean;
  damaged: string[];
  /** Larger pieces shown see-through around the damaged one. */
  within?: string[];
  /** Structure and title of the matching clinical correlate. */
  details?: string[];
  /**
   * "S <id>" if the damaged part belongs to the pathway that starts on the side of
   * the lesion, "O <id>" if to the one that starts on the opposite side.
   */
  pathways?: string[];
  /** What the 3D view leaves out. */
  note?: string;
}

export interface Lesion extends Placement {
  /** Heading for a lesion that is not one-sided. */
  extent: 'Both sides' | 'Both eyes' | 'Signs';
  /** Signs on the side of the lesion, or all of them if it is not one-sided. */
  signs: string[];
  oppositeSigns: string[];
  /** Signs that depend on something other than side, such as the dominant hemisphere. */
  otherSigns: string[];
  textEntries: string[];
  sources: string[];
}

const split = (text: string, by: string) =>
  text
    .split(by)
    .map((part) => part.trim())
    .filter(Boolean);

const usable = (reviewed.syndromes as Reviewed[]).filter((s) => s.signs_safe && !s.model_issue_to_fix_first);

export const lesions: Lesion[] = (placements as Placement[]).flatMap((placement) => {
  const syndrome = usable.find((s) => s.name === placement.name);
  if (!syndrome) return [];
  const [prefix, both] = /^both (sides|eyes)(?=:|$)/.exec(syndrome.lesion_side_or_both) ?? [''];
  const own = syndrome.lesion_side_or_both.slice(prefix.length).replace(/^:/, '');
  const opposite = split(syndrome.opposite_side, ';');
  const unsided = (sign: string) => /dominant|may also occur/.test(sign);
  return [
    {
      ...placement,
      extent: both === 'eyes' ? 'Both eyes' : both ? 'Both sides' : 'Signs',
      signs: split(own, ';'),
      oppositeSigns: opposite.filter((sign) => !unsided(sign)),
      otherSigns: opposite.filter(unsided),
      textEntries: syndrome.text_entries,
      sources: syndrome.sources,
    },
  ];
});

/** Reviewed syndromes that no entry in lesions.json places yet. */
export const unplaced = usable.map((s) => s.name).filter((name) => !lesions.some((l) => l.name === name));

export const lesionsOf = (structureId: string) =>
  lesions.filter((l) => l.textEntries.includes(structureId) || l.damaged.includes(structureId));

export interface LesionPathway {
  id: string;
  start: Hemisphere;
}

/** Pathways to trace, each from the side that takes it through the damaged piece. */
export function lesionPathways(lesion: Lesion, side: Hemisphere): LesionPathway[] {
  return (lesion.pathways ?? []).map((entry) => {
    const [code, id] = entry.split(' ');
    const start = code === 'S' ? side : side === 'left' ? 'right' : 'left';
    return { id, start };
  });
}

export function lesionLook(atlas: Atlas, lesion: Lesion, side: Hemisphere): TraceLook {
  const stops = (ids: string[]) =>
    ids.map((id) => ({
      id,
      side: lesion.oneSided ? ('S' as const) : ('B' as const),
      mode: 'point' as const,
    }));
  const damaged = traceLook(atlas, stops(lesion.damaged), side);
  const around = traceLook(atlas, stops(lesion.within ?? []), side);
  const solid = new Set([...damaged.solid, ...damaged.tint]);
  const tint = new Set([...around.solid, ...around.tint].filter((mesh) => !solid.has(mesh)));
  return { solid, tint };
}

/** Damaged pieces that the model does not split into left and right. */
export function undivided(atlas: Atlas, lesion: Lesion, look: TraceLook): string[] {
  if (!lesion.oneSided) return [];
  const names = [...look.solid]
    .filter((mesh) => onSide(atlas, [mesh], 'left').length && onSide(atlas, [mesh], 'right').length)
    .map((mesh) => structureForMesh(atlas, mesh)?.name ?? mesh);
  return [...new Set(names)];
}
