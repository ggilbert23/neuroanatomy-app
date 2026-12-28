import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type AnkiFile, cardsFor, widerCards } from '../src/anki';
import type { StructureFile } from '../src/types';

const card = (s: 'u' | 's' | 'b') => ({ q: 'q', a: 'a', x: '', s });
const sample: AnkiFile = {
  meta: { exported: '2026-01-01' },
  cards: { '1': card('u'), '2': card('s'), '3': card('b') },
  structures: { putamen: ['1', '2', '3', 'gone'] },
};

describe('flashcards', () => {
  it('counts buried cards as unsuspended and skips unknown ones', () => {
    const { active, suspended } = cardsFor(sample, 'putamen');
    expect(active.map((c) => c.s)).toEqual(['u', 'b']);
    expect(suspended.map((c) => c.s)).toEqual(['s']);
    expect(cardsFor(sample, 'insula')).toEqual({ active: [], suspended: [] });
  });

  it('point to the nearest wider structure that has more cards', () => {
    const list = JSON.parse(readFileSync('public/data/structures.json', 'utf8')) as StructureFile;
    const above = ['brain', 'cerebrum', 'basal_ganglia'].map((id) =>
      list.structures.find((s) => s.id === id)!,
    );
    const anki = {
      ...sample,
      structures: { brain: ['1', '2', '3'], cerebrum: ['1', '2'], basal_ganglia: ['1'] },
    };
    expect(widerCards(anki, 'putamen', above)).toMatchObject({
      structure: { id: 'basal_ganglia' },
      count: 1,
    });
    expect(widerCards(anki, 'basal_ganglia', above)).toMatchObject({
      structure: { id: 'cerebrum' },
      count: 2,
    });
    expect(widerCards(anki, 'brain', [])).toBeNull();
  });

  it('are never tracked by git', () => {
    const tracked = execSync('git ls-files', { encoding: 'utf8' });
    expect(tracked).not.toMatch(/anki_cards|^private\/|\.apkg|\.colpkg|\.anki2/m);
  });

  const path = 'private/anki_cards.json';
  it.skipIf(!existsSync(path))('match the structure list and hold plain text', () => {
    const anki = JSON.parse(readFileSync(path, 'utf8')) as AnkiFile;
    const list = JSON.parse(readFileSync('public/data/structures.json', 'utf8')) as StructureFile;
    const ids = new Set(list.structures.map((s) => s.id));
    expect(Object.keys(anki.structures).filter((id) => !ids.has(id))).toEqual([]);
    expect(
      Object.values(anki.structures)
        .flat()
        .filter((id) => !anki.cards[id]),
    ).toEqual([]);
    const messy = /<(img|div|br|b|i|span)\b|\{\{c\d|\[sound:|&nbsp;/i;
    const bad = Object.entries(anki.cards).filter(
      ([, c]) => !c.q || !c.a || !['u', 's', 'b'].includes(c.s) || messy.test(c.q + c.a + c.x),
    );
    expect(bad.map(([id]) => id)).toEqual([]);
  });
});
