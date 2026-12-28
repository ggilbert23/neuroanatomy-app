import { useEffect, useState } from 'react';

export interface AnkiCard {
  /** Question, with [...] for each blank. */
  q: string;
  /** The same text with the answer filled in. */
  a: string;
  /** Extra notes. May be empty. */
  x: string;
  /** u = unsuspended, s = suspended, b = buried. */
  s: 'u' | 's' | 'b';
}

export interface AnkiFile {
  meta: { exported: string };
  cards: Record<string, AnkiCard>;
  structures: Record<string, string[]>;
}

/** Buried cards are only put off until tomorrow, so they count as unsuspended. */
export function cardsFor(anki: AnkiFile, structureId: string): { active: AnkiCard[]; suspended: AnkiCard[] } {
  const cards = (anki.structures[structureId] ?? []).flatMap((id) => anki.cards[id] ?? []);
  return {
    active: cards.filter((card) => card.s !== 's'),
    suspended: cards.filter((card) => card.s === 's'),
  };
}

/**
 * The owner's own flashcards. Only their private copy of the app has this
 * file, so everywhere else this returns null and nothing about cards is shown.
 */
export function useAnki(): AnkiFile | null {
  const [anki, setAnki] = useState<AnkiFile | null>(null);
  useEffect(() => {
    if (!__HAS_ANKI__) return;
    let current = true;
    fetch('./data/anki_cards.json')
      .then((response) => (response.ok ? (response.json() as Promise<AnkiFile>) : null))
      .then((file) => current && setAnki(file))
      .catch((error) => console.error(error));
    return () => {
      current = false;
    };
  }, []);
  return anki;
}
