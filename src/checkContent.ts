import { applyLectures, lectureIds } from './lectures';
import { plain } from './text';
import type { ClinicalFile, LectureFile, ModelFile, StructureFile } from './types';

const ID = /^[a-z][a-z0-9_]*$/;
const LECTURE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Longer text is hard to read in the panel, and may be copied from a slide. */
const MAX_LENGTH = 700;

const LECTURE_KEYS = ['id', 'title', 'week', 'covers', 'add_structures', 'update'];
const STRUCTURE_KEYS = [
  'id',
  'name',
  'synonyms',
  'region',
  'parent',
  'kind',
  'sides',
  'priority',
  'show_in',
  'show',
  'function',
  'blood_supply',
  'correlates',
];
const UPDATE_KEYS = ['add_synonyms', 'priority', 'function', 'blood_supply', 'add_correlates', 'notes'];
const CORRELATE_KEYS = ['title', 'signs', 'side'];

interface Input {
  list: StructureFile;
  models: ModelFile;
  clinical: ClinicalFile;
  lectures: LectureFile[];
  /** Every ID that has ever gone live. */
  publishedIds: string[];
}

/** Returns one plain sentence per problem. An empty list means the content is safe to publish. */
export function checkContent({ list, models, clinical, lectures, publishedIds }: Input): string[] {
  const problems: string[] = [];
  const report = (where: string, what: string) => problems.push(`${where}: ${what}`);
  const unknownKeys = (where: string, value: object, allowed: string[]) => {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) report(where, `unknown field "${key}"`);
    }
  };
  const checkText = (where: string, text: unknown) => {
    if (typeof text !== 'string' || !text.trim()) report(where, 'text is empty');
    else if (text.length > MAX_LENGTH)
      report(where, `text is over ${MAX_LENGTH} characters; shorten and reword it`);
    else if (/<\/?[a-z][^>]*>|\*\*|\]\(/i.test(text))
      report(where, 'use plain text, without HTML or Markdown');
  };

  // Lecture files, before they are merged.
  const baseIds = new Set(list.structures.map((s) => s.id));
  const regions = new Set(list.structures.map((s) => s.region));
  const kinds = new Set(list.structures.map((s) => s.kind));
  const addedIds = new Set(lectures.flatMap((l) => (l.add_structures ?? []).map((s) => s.id)));
  const known = (id: string) => baseIds.has(id) || addedIds.has(id);
  const nameOwner = new Map<string, string>();
  for (const s of list.structures)
    for (const label of [s.name, ...s.synonyms]) nameOwner.set(plain(label), s.id);
  const lectureSeen = new Set<string>();
  const replacedBy = new Map<string, string>();

  for (const lecture of lectures) {
    const at = `lecture ${lecture.id}`;
    unknownKeys(at, lecture, LECTURE_KEYS);
    if (!LECTURE_ID.test(lecture.id ?? '')) report(at, 'id must be lowercase words joined by hyphens');
    if (lectureSeen.has(lecture.id)) report(at, 'another lecture has the same id');
    lectureSeen.add(lecture.id);
    checkText(`${at}, title`, lecture.title);
    if (!Number.isInteger(lecture.week) || lecture.week < 1) report(at, 'week must be a whole number from 1');
    for (const id of lecture.covers ?? []) if (!known(id)) report(at, `covers unknown structure "${id}"`);

    for (const s of lecture.add_structures ?? []) {
      const here = `${at}, new structure ${s.id}`;
      unknownKeys(here, s, STRUCTURE_KEYS);
      checkText(`${here}, name`, s.name);
      checkText(`${here}, function`, s.function);
      for (const label of [s.name ?? '', ...(s.synonyms ?? [])]) {
        const owner = nameOwner.get(plain(label));
        if (owner && owner !== s.id)
          report(here, `"${label}" already belongs to ${owner}; use "update" for that entry instead`);
        nameOwner.set(plain(label), s.id);
      }
      if (!regions.has(s.region)) report(here, `unknown region "${s.region}"`);
      if (!kinds.has(s.kind)) report(here, `unknown kind "${s.kind}"`);
      if (!['left_and_right', 'midline'].includes(s.sides)) report(here, `unknown sides "${s.sides}"`);
      if (s.show_in && s.show) report(here, 'use "show_in" or "show", not both');
      for (const id of [...(s.show_in ? [s.show_in] : []), ...(s.show ?? [])]) {
        if (!Object.values(models.meshes).some((mesh) => mesh.id === id))
          report(here, `"${id}" has no 3D piece to highlight`);
      }
    }

    for (const [id, change] of Object.entries(lecture.update ?? {})) {
      const here = `${at}, update of ${id}`;
      if (!known(id)) report(here, 'no structure has this id');
      unknownKeys(here, change, UPDATE_KEYS);
      for (const field of ['function', 'blood_supply'] as const) {
        if (change[field] === undefined) continue;
        checkText(`${here}, ${field}`, change[field]);
        const other = replacedBy.get(`${id} ${field}`);
        if (other) report(here, `${field} is also replaced by lecture ${other}; keep one`);
        replacedBy.set(`${id} ${field}`, lecture.id);
      }
      for (const note of change.notes ?? []) checkText(`${here}, note`, note);
      for (const label of change.add_synonyms ?? []) {
        const owner = nameOwner.get(plain(label));
        if (owner) report(here, `"${label}" already belongs to ${owner}`);
        nameOwner.set(plain(label), id);
      }
    }
    for (const correlate of [
      ...(lecture.add_structures ?? []).flatMap((s) => s.correlates ?? []),
      ...Object.values(lecture.update ?? {}).flatMap((u) => u.add_correlates ?? []),
    ]) {
      unknownKeys(`${at}, correlate ${correlate.title}`, correlate, CORRELATE_KEYS);
    }
    if (!lectureIds(lecture).length) report(at, 'covers no structures');
  }

  // Everything together, exactly as the app will show it.
  const merged = applyLectures({ list, models, clinical }, lectures);
  const byId = new Map(merged.list.structures.map((s) => [s.id, s]));
  const seen = new Set<string>();
  for (const s of merged.list.structures) {
    if (seen.has(s.id)) report(s.id, 'this id is used twice');
    seen.add(s.id);
    if (!ID.test(s.id)) report(s.id, 'ids use lowercase letters, numbers and underscores');
    if (!['step1_core', 'course_detail'].includes(s.priority))
      report(s.id, `unknown priority "${s.priority}"`);
    if (s.parent && !byId.has(s.parent)) report(s.id, `parent "${s.parent}" does not exist`);
    const trail = new Set<string>();
    for (let up = byId.get(s.id); up; up = up.parent ? byId.get(up.parent) : undefined) {
      if (trail.has(up.id)) {
        report(s.id, 'its parents form a loop');
        break;
      }
      trail.add(up.id);
    }
    if (!merged.models.structures[s.id]) report(s.id, 'missing from the 3D model index');
  }

  for (const [id, entry] of Object.entries(merged.clinical.entries)) {
    if (!byId.has(id)) report(id, 'has clinical text but is not in the structure list');
    if (entry.function !== undefined) checkText(`${id}, function`, entry.function);
    const titles = new Set<string>();
    for (const correlate of entry.correlates ?? []) {
      checkText(`${id}, correlate title`, correlate.title);
      checkText(`${id}, correlate ${correlate.title}`, correlate.signs);
      if (titles.has(plain(correlate.title ?? '')))
        report(id, `correlate "${correlate.title}" is listed twice`);
      titles.add(plain(correlate.title ?? ''));
    }
    for (const key of [
      ...(entry.sources ?? []),
      ...(entry.correlates ?? []).flatMap((c) => c.sources ?? []),
    ]) {
      if (!merged.clinical.sources[key]) report(id, `cites unknown source "${key}"`);
    }
  }

  const published = new Set(publishedIds);
  for (const id of published)
    if (!byId.has(id)) report(id, 'was published before and must not be removed or renamed');
  const unrecorded = [...byId.keys()].filter((id) => !published.has(id));
  if (unrecorded.length)
    report('published-ids.json', `run "npm run record-ids" to record: ${unrecorded.join(', ')}`);
  return problems;
}
