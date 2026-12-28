import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LAYERS, ancestors, buildAtlas, highlightMeshes, structureForMesh } from '../src/atlas';
import { ROUND_LENGTH, answer, createQuiz, isFinished, missedIds, nextQuestion, quizPool } from '../src/quiz';
import type { ClinicalFile, ModelFile, StructureFile } from '../src/types';

const read = <T>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8')) as T;
const atlas = buildAtlas(
  read<StructureFile>('structures'),
  read<ModelFile>('models'),
  read<ClinicalFile>('clinical_content'),
);
const everything = quizPool(atlas, { topic: 'all', coreOnly: false });

describe('quiz', () => {
  it('only asks about structures that a click can identify', () => {
    for (const { id } of everything) {
      for (const mesh of highlightMeshes(atlas, id)) expect(structureForMesh(atlas, mesh)!.id).toBe(id);
    }
  });

  it('has questions for every topic', () => {
    for (const { id } of LAYERS)
      expect(quizPool(atlas, { topic: id, coreOnly: false }).length, id).toBeGreaterThan(0);
  });

  it('offers four different names, one right, and none that contains the target', () => {
    for (const target of everything) {
      const [question] = createQuiz(atlas, 'name', [target]).questions;
      expect(new Set(question.choices.map((id) => atlas.byId.get(id)!.name)).size, target.id).toBe(4);
      expect(question.choices).toContain(target.id);
      const parents = ancestors(atlas, target.id).map((s) => s.id);
      expect(question.choices.filter((id) => parents.includes(id))).toEqual([]);
    }
  });

  it('counts the first answer only, and lists what was missed', () => {
    let quiz = createQuiz(atlas, 'find', everything);
    expect(quiz.questions).toHaveLength(ROUND_LENGTH);
    const [first, second] = quiz.questions;
    quiz = nextQuestion(answer(answer(quiz, second.id), first.id));
    quiz = nextQuestion(answer(quiz, null));
    while (!isFinished(quiz)) quiz = nextQuestion(answer(quiz, quiz.questions[quiz.index].id));
    expect(missedIds(quiz)).toEqual([first.id, second.id]);
  });
});
