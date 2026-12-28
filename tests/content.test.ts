import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAtlas, highlightMeshes, searchStructures } from '../src/atlas';
import { checkContent } from '../src/checkContent';
import { loadLectures } from '../src/lectures';
import type { ClinicalFile, LectureFile, ModelFile, StructureFile } from '../src/types';

const read = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;
const list = read<StructureFile>('public/data/structures.json');
const models = read<ModelFile>('public/data/models.json');
const clinical = read<ClinicalFile>('public/data/clinical_content.json');
const publishedIds = read<string[]>('published-ids.json');

describe('content that is about to go live', () => {
  it('has no broken or duplicate entries', () => {
    expect(checkContent({ list, models, clinical, lectures: loadLectures(), publishedIds })).toEqual([]);
  });

  it('keeps only lecture data files in the lectures folder, named after their id', () => {
    const names = readdirSync('lectures')
      .filter((name) => name !== 'README.md')
      .sort();
    expect(names).toEqual(
      loadLectures()
        .map((lecture) => `${lecture.id}.json`)
        .sort(),
    );
  });
});

/** Made-up content, only for testing how lecture files behave. */
const sample: LectureFile = {
  id: 'test-lecture',
  title: 'Test lecture',
  week: 3,
  covers: ['putamen'],
  add_structures: [
    {
      id: 'test_structure',
      name: 'Test structure',
      region: 'Basal ganglia',
      parent: 'basal_ganglia',
      kind: 'solid',
      sides: 'left_and_right',
      priority: 'course_detail',
      show_in: 'putamen',
      function: 'Test function.',
      correlates: [{ title: 'Test sign', signs: 'Test signs.' }],
    },
  ],
  update: {
    insula: { add_synonyms: ['test synonym'], function: 'Replaced text.', notes: ['Test note.'] },
  },
};
const recorded = [...publishedIds, 'test_structure'];
const check = (lectures: LectureFile[], ids = recorded) =>
  checkContent({ list, models, clinical, lectures, publishedIds: ids }).join('\n');

describe('lecture files', () => {
  it('add and change content, and record which lecture it came from', () => {
    expect(check([sample])).toBe('');
    const atlas = buildAtlas(list, models, clinical, [sample]);
    expect(highlightMeshes(atlas, 'test_structure')).toEqual(['putamen__L', 'putamen__R']);
    expect(searchStructures(atlas.structures, 'test synonym')[0].id).toBe('insula');
    expect(atlas.clinical.insula.function).toBe('Replaced text.');
    expect(atlas.clinical.insula.changed_by).toEqual({ function: 'test-lecture' });
    expect(atlas.clinical.insula.correlates).toEqual(clinical.entries.insula.correlates);
    const tagged = atlas.structures.filter((s) => s.lectures?.includes('test-lecture')).map((s) => s.id);
    expect(tagged.sort()).toEqual(['insula', 'putamen', 'test_structure']);
  });

  it('leave the base content untouched', () => {
    const before = JSON.stringify([list, models, clinical]);
    buildAtlas(list, models, clinical, [sample]);
    expect(JSON.stringify([list, models, clinical])).toBe(before);
  });

  const broken: [string, Partial<LectureFile>, string][] = [
    ['an unknown structure', { covers: ['nope'] }, 'covers unknown structure "nope"'],
    ['a misspelled field', { update: { insula: { note: ['x'] } as object } }, 'unknown field "note"'],
    ['an update of an unknown id', { update: { nope: { notes: ['x'] } } }, 'no structure has this id'],
    [
      'a structure that already exists under that name',
      { add_structures: [{ ...sample.add_structures![0], name: 'Putamen' }] },
      'already belongs to putamen',
    ],
    [
      'a reused id',
      { add_structures: [{ ...sample.add_structures![0], id: 'putamen' }] },
      'this id is used twice',
    ],
    [
      'a highlight without a 3D piece',
      { add_structures: [{ ...sample.add_structures![0], show_in: 'basal_ganglia' }] },
      'has no 3D piece to highlight',
    ],
    ['long copied text', { update: { insula: { notes: ['word '.repeat(200)] } } }, 'shorten and reword'],
  ];
  it.each(broken)('are blocked for %s', (_, change, message) => {
    expect(check([{ ...sample, ...change }])).toContain(message);
  });

  it('are blocked when two replace the same text', () => {
    const second = {
      ...sample,
      id: 'second',
      add_structures: [],
      update: { insula: { function: 'Other.' } },
    };
    expect(check([sample, second])).toContain('also replaced by lecture test-lecture');
  });

  it('are blocked when a published id disappears or a new one is not recorded', () => {
    expect(check([], [...publishedIds, 'old_id'])).toContain('must not be removed or renamed');
    expect(check([sample], publishedIds)).toContain('npm run record-ids');
  });
});
