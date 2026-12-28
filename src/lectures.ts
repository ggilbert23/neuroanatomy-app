import type { ClinicalFile, Correlate, LectureFile, ModelFile, StructureFile } from './types';

/** Reads every file in the lectures folder. A new file is picked up without code changes. */
export function loadLectures(): LectureFile[] {
  const files = import.meta.glob<LectureFile>('../lectures/*.json', { eager: true, import: 'default' });
  return sortLectures(Object.values(files));
}

export function sortLectures(lectures: LectureFile[]): LectureFile[] {
  return [...lectures].sort((a, b) => a.week - b.week || a.id.localeCompare(b.id));
}

export const lectureName = (lecture: LectureFile) => `Week ${lecture.week}: ${lecture.title}`;

const sourceKey = (lecture: LectureFile) => `lecture:${lecture.id}`;

/** IDs a lecture teaches: the ones it lists, changes or adds. */
export function lectureIds(lecture: LectureFile): string[] {
  return [
    ...new Set([
      ...(lecture.covers ?? []),
      ...Object.keys(lecture.update ?? {}),
      ...(lecture.add_structures ?? []).map((s) => s.id),
    ]),
  ];
}

interface Content {
  list: StructureFile;
  models: ModelFile;
  clinical: ClinicalFile;
}

/**
 * Lays lecture files over the base content and returns new copies. The base
 * files stay as they are, so refreshing them never loses lecture material.
 */
export function applyLectures(base: Content, lectures: LectureFile[]): Content {
  const list = { ...base.list, structures: base.list.structures.map((s) => ({ ...s })) };
  const models = { ...base.models, structures: { ...base.models.structures } };
  const clinical = {
    ...base.clinical,
    sources: { ...base.clinical.sources },
    entries: { ...base.clinical.entries },
  };
  const byId = new Map(list.structures.map((s) => [s.id, s]));

  for (const lecture of sortLectures(lectures)) {
    const key = sourceKey(lecture);
    clinical.sources[key] = { title: `Your lecture, ${lectureName(lecture)}` };
    const credited = (correlates: Correlate[] = []) => correlates.map((c) => ({ ...c, sources: [key] }));

    for (const added of lecture.add_structures ?? []) {
      const { function: text, blood_supply, correlates, show_in, show, ...structure } = added;
      const full = { synonyms: [], ...structure, mesh_names: [], added_by: lecture.id };
      list.structures.push(full);
      byId.set(full.id, full);
      models.structures[full.id] = show_in
        ? { status: 'inside_bigger_model', show: show_in }
        : show?.length
          ? {
              status: 'highlight_group',
              show,
              message: 'Highlights the related pieces that have a 3D model.',
            }
          : { status: 'missing' };
      clinical.entries[full.id] = {
        function: text,
        blood_supply: blood_supply ?? null,
        correlates: credited(correlates),
        sources: [key],
      };
    }

    for (const [id, change] of Object.entries(lecture.update ?? {})) {
      const structure = byId.get(id);
      if (!structure) continue;
      structure.synonyms = [...structure.synonyms, ...(change.add_synonyms ?? [])];
      if (change.priority) structure.priority = change.priority;
      const entry = clinical.entries[id] ?? {};
      clinical.entries[id] = {
        ...entry,
        ...(change.function && { function: change.function }),
        ...(change.blood_supply && { blood_supply: change.blood_supply }),
        changed_by: {
          ...entry.changed_by,
          ...(change.function && { function: lecture.id }),
          ...(change.blood_supply && { blood_supply: lecture.id }),
        },
        correlates: [...(entry.correlates ?? []), ...credited(change.add_correlates)],
        lecture_notes: [
          ...(entry.lecture_notes ?? []),
          ...(change.notes ?? []).map((text) => ({ text, lecture: lecture.id })),
        ],
        sources: [...(entry.sources ?? []), key],
      };
    }

    for (const id of lectureIds(lecture)) {
      const structure = byId.get(id);
      if (structure) structure.lectures = [...(structure.lectures ?? []), lecture.id];
    }
  }
  return { list, models, clinical };
}
