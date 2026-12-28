import { useEffect, useRef, useState } from 'react';
import { type AnkiCard, type AnkiFile, cardsFor, widerCards } from '../anki';
import type { Structure } from '../types';

const PAGE = 30;

interface Props {
  anki: AnkiFile;
  structureId: string;
  ancestors: Structure[];
  /** Scrolls here on arrival, after following a link to a wider structure's cards. */
  focus: boolean;
  onWider(id: string): void;
}

export function AnkiCards({ anki, structureId, ancestors, focus, onWider }: Props) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focus) section.current?.scrollIntoView();
  }, [focus]);
  const wider = widerCards(anki, structureId, ancestors);
  const { active, suspended } = cardsFor(anki, structureId);
  const link = wider && (
    <button className="link wider" onClick={() => onWider(wider.structure.id)}>
      All {wider.structure.name} cards ({wider.count})
    </button>
  );
  return (
    <section ref={section}>
      <h3>AnKing cards</h3>
      {active.length + suspended.length === 0 ? (
        <>
          <p className="pending">No cards in your deck matched this structure by itself.</p>
          {link}
        </>
      ) : (
        <>
          <CardList title="Unsuspended" cards={active} />
          <CardList title="Suspended" cards={suspended} />
          {link}
          <p className="cards-date">From your deck export of {anki.meta.exported}.</p>
        </>
      )}
    </section>
  );
}

function CardList({ title, cards }: { title: string; cards: AnkiCard[] }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  if (!cards.length) return <p className="no-cards">{title} (0)</p>;
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        {title} ({cards.length})
      </summary>
      {open && (
        <>
          <ul className="cards">
            {cards.slice(0, shown).map((card, index) => (
              <Card key={index} card={card} />
            ))}
          </ul>
          {shown < cards.length && (
            <button onClick={() => setShown(shown + PAGE)}>
              Show {Math.min(PAGE, cards.length - shown)} more
            </button>
          )}
        </>
      )}
    </details>
  );
}

function Card({ card }: { card: AnkiCard }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <li>
      <button className="card" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
        <span>{revealed ? card.a : card.q}</span>
        {revealed && card.x && <span className="extra">{card.x}</span>}
        <small>
          {revealed ? 'Hide answer' : 'Show answer'}
          {card.s === 'b' && ' · Buried'}
        </small>
      </button>
    </li>
  );
}
