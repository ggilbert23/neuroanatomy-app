import {
  type Atlas,
  type LayerId,
  ancestors,
  highlightMeshes,
  isOverlapping,
  layerOf,
  modelEntry,
  structureForMesh,
} from './atlas';
import type { Structure } from './types';

export type QuizMode = 'find' | 'name';

export interface QuizSetup {
  mode: QuizMode;
  /** "all", a layer ID, or "lecture:" and a lecture ID. */
  topic: string;
  coreOnly: boolean;
}

export interface Question {
  id: string;
  layer: LayerId;
  /** Answer options for "name" questions. Empty for "find" questions. */
  choices: string[];
}

export interface Quiz {
  mode: QuizMode;
  questions: Question[];
  index: number;
  /** IDs answered, in question order. null means the answer was shown. */
  answers: (string | null)[];
}

export const ROUND_LENGTH = 10;

type Random = () => number;

function shuffle<T>(items: T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const targetLayer = (atlas: Atlas, id: string) => layerOf(atlas, highlightMeshes(atlas, id)[0]);

/** Structures with a 3D shape of their own, so that one click is clearly right or wrong. */
export function quizPool(atlas: Atlas, { topic, coreOnly }: Omit<QuizSetup, 'mode'>): Structure[] {
  return atlas.structures.filter((structure) => {
    if (modelEntry(atlas, structure.id).status !== 'own_model') return false;
    if (coreOnly && structure.priority !== 'step1_core') return false;
    const meshes = highlightMeshes(atlas, structure.id);
    if (meshes.some((m) => isOverlapping(atlas, m) || structureForMesh(atlas, m)?.id !== structure.id))
      return false;
    if (topic === 'all') return true;
    if (topic.startsWith('lecture:'))
      return structure.lectures?.includes(topic.slice('lecture:'.length)) ?? false;
    return targetLayer(atlas, structure.id) === topic;
  });
}

function choicesFor(atlas: Atlas, target: Structure, random: Random): string[] {
  const family = new Set([target.id, ...ancestors(atlas, target.id).map((s) => s.id)]);
  const layer = targetLayer(atlas, target.id);
  const others = quizPool(atlas, { topic: 'all', coreOnly: false }).filter(
    (s) => !family.has(s.id) && !ancestors(atlas, s.id).some((a) => a.id === target.id),
  );
  // Close neighbors make better wrong answers than something from another system.
  const nearness = (s: Structure) =>
    s.region === target.region ? 0 : targetLayer(atlas, s.id) === layer ? 1 : 2;
  const wrong = shuffle(others, random)
    .sort((a, b) => nearness(a) - nearness(b))
    .slice(0, 3);
  return shuffle([target, ...wrong], random).map((s) => s.id);
}

export function createQuiz(
  atlas: Atlas,
  mode: QuizMode,
  targets: Structure[],
  random: Random = Math.random,
): Quiz {
  const questions = shuffle(targets, random)
    .slice(0, ROUND_LENGTH)
    .map((target) => ({
      id: target.id,
      layer: targetLayer(atlas, target.id),
      choices: mode === 'name' ? choicesFor(atlas, target, random) : [],
    }));
  return { mode, questions, index: 0, answers: [] };
}

export const isAnswered = (quiz: Quiz) => quiz.answers.length > quiz.index;
export const isFinished = (quiz: Quiz) => quiz.index >= quiz.questions.length;

/** The first answer to a question counts. Later ones are ignored. */
export function answer(quiz: Quiz, id: string | null): Quiz {
  if (isFinished(quiz) || isAnswered(quiz)) return quiz;
  return { ...quiz, answers: [...quiz.answers, id] };
}

export function nextQuestion(quiz: Quiz): Quiz {
  return isAnswered(quiz) ? { ...quiz, index: quiz.index + 1 } : quiz;
}

export function missedIds(quiz: Quiz): string[] {
  return quiz.questions
    .filter((q, i) => i < quiz.answers.length && quiz.answers[i] !== q.id)
    .map((q) => q.id);
}
