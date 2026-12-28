import { type ReactNode, useState } from 'react';
import type { AnkiFile } from '../anki';
import { type Atlas, ancestors, hasTwoSides, highlightMeshes, modelEntry, relatedMeshes } from '../atlas';
import { lectureName } from '../lectures';
import { type Lesion, lesionsOf } from '../lesion';
import { selectionOnSide, switchesSides, traceableIds } from '../trace';
import type { CranialNerveDetail, Structure, TractDetail } from '../types';
import type { Selection, SideChoice } from '../viewState';
import { AnkiCards } from './AnkiCards';

interface Props {
  atlas: Atlas;
  anki: AnkiFile | null;
  selection: Selection | null;
  onPick(id: string): void;
  onSide(side: SideChoice): void;
  onToggleRelated(): void;
  /** null until the models have loaded. */
  onTrace: ((id: string) => void) | null;
  onLesion: ((lesion: Lesion) => void) | null;
  onClose(): void;
}

const NOT_WRITTEN = <p className="pending">Not written yet.</p>;

export function DetailPanel(props: Props) {
  const { atlas, selection } = props;
  const structure = selection && atlas.byId.get(selection.id);
  const [cardsTarget, setCardsTarget] = useState<string | null>(null);
  return (
    <aside className="detail" aria-label="Structure details">
      {structure ? (
        <Details
          key={structure.id}
          {...props}
          onPick={(id) => {
            setCardsTarget(null);
            props.onPick(id);
          }}
          selection={selection}
          structure={structure}
          cardsTarget={cardsTarget}
          onWiderCards={(id) => {
            setCardsTarget(id);
            props.onPick(id);
          }}
        />
      ) : (
        <div className="empty">
          <h2>Click any structure</h2>
          <p>Its name, function and clinical correlates appear here.</p>
          <ul>
            <li>Drag to rotate. Scroll or pinch to zoom.</li>
            <li>Right-drag, or drag with two fingers on a touchscreen, to move the model.</li>
            <li>Search to find a structure that is buried inside the brain.</li>
          </ul>
        </div>
      )}
    </aside>
  );
}

function Details({
  atlas,
  anki,
  selection,
  structure,
  onPick,
  onSide,
  onToggleRelated,
  onTrace,
  onLesion,
  onClose,
  cardsTarget,
  onWiderCards,
}: Props & {
  selection: Selection;
  structure: Structure;
  cardsTarget: string | null;
  onWiderCards(id: string): void;
}) {
  const { id } = structure;
  const clinical = atlas.clinical[id];
  const tract = atlas.tracts.get(id);
  const nerve = atlas.nerves.get(id);
  const meshes = highlightMeshes(atlas, id);
  const clickedSide = selection.mesh && atlas.meshes[selection.mesh].side;
  const side = clickedSide && clickedSide !== 'midline' ? clickedSide : selection.side;
  const switches = switchesSides(atlas, id);
  const lit = (choice: SideChoice) => selectionOnSide(atlas, id, meshes, choice).join();
  const sameEitherWay = lit('left') === lit('right');
  const inside = atlas.insideOf.get(id) ?? [];
  const parts = atlas.children.get(id) ?? [];
  const trail = ancestors(atlas, id);
  const correlates = clinical?.correlates ?? [];
  const uncertain = [
    ...new Set([
      ...(clinical?.unverified ?? []),
      ...(tract?.uncertain ?? []),
      ...(atlas.flags.get(id) ?? []),
    ]),
  ];
  const sourceKeys = [
    ...new Set([
      ...[...(clinical?.sources ?? []), ...correlates.flatMap((c) => c.sources ?? [])].map(
        (key) => `clinical:${key}`,
      ),
      ...(tract?.sources ?? []),
    ]),
  ].filter((key) => atlas.sources[key]);
  const taughtIn = atlas.lectures.filter((lecture) => structure.lectures?.includes(lecture.id));
  const fromLecture = (lectureId?: string) => {
    const lecture = atlas.lectures.find((l) => l.id === lectureId);
    return lecture && <span className="cite">From {lectureName(lecture)}</span>;
  };
  const citation = (keys: string[] = []) =>
    keys
      .map((key) => sourceKeys.indexOf(`clinical:${key}`) + 1)
      .filter((number) => number > 0)
      .map((number) => `[${number}]`)
      .join(' ');

  return (
    <article>
      <header>
        <p className="trail">{trail.length ? trail.map((s) => s.name).join(' › ') : structure.region}</p>
        <h2>{structure.name}</h2>
        {structure.synonyms.length > 0 && (
          <p className="synonyms">Also called {structure.synonyms.join(', ')}</p>
        )}
        <p className="priority">{structure.priority === 'step1_core' ? 'Step 1 core' : 'Course detail'}</p>
        {taughtIn.length > 0 && <p className="taught">Taught in {taughtIn.map(lectureName).join('; ')}</p>}
        <button className="close" onClick={onClose} aria-label="Close details">
          Close
        </button>
      </header>

      {hasTwoSides(atlas, meshes) && !sameEitherWay && (
        <div className="segmented" role="group" aria-label="Side to highlight">
          {(['left', 'both', 'right'] as const).map((choice) => (
            <button key={choice} aria-pressed={side === choice} onClick={() => onSide(choice)}>
              {choice === 'both' ? 'Both' : `${switches ? 'Starts ' : ''}${choice}`}
            </button>
          ))}
        </div>
      )}

      {tract && tract.decussation.crosses !== 'no' && meshes.length > 0 && (
        <p className="model-note">{sideNote(atlas, tract)}</p>
      )}
      {onTrace && traceableIds.includes(id) && (
        <button className="primary" onClick={() => onTrace(id)}>
          Trace this pathway
        </button>
      )}
      <ModelNotice atlas={atlas} structure={structure} onPick={onPick} />
      {relatedMeshes(atlas, id).length > 0 && (
        <label className="related">
          <input
            id="show-related"
            type="checkbox"
            checked={selection.showRelated}
            onChange={onToggleRelated}
          />
          <span>Also show a related piece. {modelEntry(atlas, id).also_show_note}</span>
        </label>
      )}

      {uncertain.length > 0 && (
        <p className="unconfirmed">
          Parts of this text are not confirmed by a source. See “Not confirmed” below.
        </p>
      )}
      <Section title="Function">
        {clinical?.function ? <p>{clinical.function}</p> : NOT_WRITTEN}
        {fromLecture(clinical?.changed_by?.function)}
      </Section>

      {clinical?.lecture_notes && clinical.lecture_notes.length > 0 && (
        <Section title="From your lectures">
          <ul>
            {clinical.lecture_notes.map((note) => (
              <li key={note.text}>
                {note.text} {fromLecture(note.lecture)}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Clinical correlates">
        {correlates.length ? (
          correlates.map((correlate) => (
            <div className="correlate" key={correlate.title}>
              <h4>{correlate.title}</h4>
              <p>
                {correlate.signs} <span className="cite">{citation(correlate.sources)}</span>
              </p>
              {correlate.side && (
                <p className="side">
                  <b>Side:</b> {correlate.side}
                </p>
              )}
            </div>
          ))
        ) : clinical?.correlates ? (
          <p>No classic correlate listed for this structure.</p>
        ) : (
          NOT_WRITTEN
        )}
        {onLesion && lesionsOf(id).length > 0 && (
          <div className="shown-lesions">
            <p>See it as a lesion:</p>
            <ul className="links">
              {lesionsOf(id).map((lesion) => (
                <li key={lesion.name}>
                  <button className="link" onClick={() => onLesion(lesion)}>
                    {lesion.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {anki && (
        <AnkiCards
          anki={anki}
          structureId={id}
          ancestors={trail}
          focus={cardsTarget === id}
          onWider={onWiderCards}
        />
      )}

      {clinical?.blood_supply && (
        <Section title="Blood supply">
          <p>{clinical.blood_supply}</p>
          {fromLecture(clinical.changed_by?.blood_supply)}
        </Section>
      )}

      {tract && <TractSection tract={tract} />}
      {nerve && <NerveSection atlas={atlas} nerve={nerve} onPick={onPick} />}

      {parts.length > 0 && (
        <Section title="Parts">
          <Links structures={parts} onPick={onPick} />
        </Section>
      )}
      {inside.length > 0 && (
        <Section title="Found here, without a separate model">
          <Links structures={inside} onPick={onPick} />
        </Section>
      )}

      {uncertain.length > 0 && (
        <Section title="Not confirmed">
          <ul>
            {uncertain.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Section>
      )}

      {sourceKeys.length > 0 && (
        <Section title="Sources">
          <ol className="sources">
            {sourceKeys.map((key) => (
              <li key={key}>
                {atlas.sources[key].url ? (
                  <a href={atlas.sources[key].url} target="_blank" rel="noreferrer">
                    {atlas.sources[key].title}
                  </a>
                ) : (
                  atlas.sources[key].title
                )}
                {atlas.sources[key].opened === false && ' (page not checked)'}
              </li>
            ))}
          </ol>
        </Section>
      )}
      <p className="disclaimer">
        For learning only, not for clinical use. This content has not been independently reviewed yet.
      </p>
    </article>
  );
}

/** What "left" and "right" mean for a pathway that does not stay on one side. */
function sideNote(atlas: Atlas, tract: TractDetail): string {
  if (switchesSides(atlas, tract.id)) {
    return 'This pathway does not stay on one side. Left and right name the side where it starts, and the pieces past the crossing light up where it goes.';
  }
  if (tract.id === 'dentatorubrothalamic_tract') {
    return 'Left and right name the end at the thalamus. This tract starts in the dentate nucleus of the opposite side.';
  }
  return 'Left and right name where this piece lies. The whole pathway does not stay on one side. Trace it to see where it goes.';
}

function ModelNotice({
  atlas,
  structure,
  onPick,
}: {
  atlas: Atlas;
  structure: Structure;
  onPick(id: string): void;
}) {
  const entry = modelEntry(atlas, structure.id);
  if (entry.status === 'missing') {
    return (
      <p className="model-note strong">
        No 3D model exists for this structure yet, so nothing is highlighted.
      </p>
    );
  }
  if (entry.status === 'inside_bigger_model') {
    const bigger = atlas.byId.get(entry.show as string);
    return (
      <p className="model-note strong">
        {structure.name} is not modeled on its own. The highlight shows all of{' '}
        {bigger ? (
          <button className="link" onClick={() => onPick(bigger.id)}>
            {bigger.name}
          </button>
        ) : (
          'the larger structure'
        )}
        . {structure.name} is only a part of it or lies next to it.
      </p>
    );
  }
  if (entry.status === 'highlight_group') {
    return entry.message ? <p className="model-note strong">{entry.message}</p> : null;
  }
  const infos = (entry.meshes ?? []).map((name) => atlas.meshes[name]);
  const notes = [...new Set(infos.map((info) => info.note).filter(Boolean))];
  const schematic = infos.some((info) => info.quality === 'schematic');
  const drawnFrom = [...new Set(infos.flatMap((info) => info.sources ?? []))];
  const approximate = infos.some((info) => info.quality === 'approx');
  if (!approximate && !schematic && !notes.length) return null;
  return (
    <div className="model-note">
      {schematic && <b>Schematic. </b>}
      {approximate && 'The 3D shape is approximate. '}
      {notes.map((note) => note.replace(/^Schematic shape\. /, '')).join(' ')}
      {drawnFrom.length > 0 && (
        <ul className="drawn-from" aria-label="Shape drawn from">
          {drawnFrom.map((source) => (
            <li key={source}>
              {source.startsWith('https://') ? (
                <a href={source} target="_blank" rel="noreferrer">
                  {new URL(source).hostname.replace(/^www\./, '')}
                </a>
              ) : (
                source
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TractSection({ tract }: { tract: TractDetail }) {
  const { decussation } = tract;
  return (
    <Section title="Pathway">
      <dl>
        <Fact term="Carries">{tract.carries}</Fact>
        <Fact term="Starts">{tract.origin}</Fact>
      </dl>
      <ol className="neurons">
        {tract.neurons.map((neuron) => (
          <li key={neuron.order}>
            <b>{neuron.cell_body}</b>
            {neuron.location && ` (${neuron.location})`}
            <br />
            {neuron.axon_course}
          </li>
        ))}
      </ol>
      <dl>
        <Fact term={decussation.crosses === 'no' ? 'Does not cross' : 'Crosses'}>
          {[decussation.site, decussation.detail].filter(Boolean).join('. ')}
        </Fact>
        <Fact term="Ends">{tract.termination.text}</Fact>
        <Fact term="Side of the body">{tract.side_relative_to_body}</Fact>
        <Fact term="Cord levels">{tract.spinal_extent}</Fact>
      </dl>
    </Section>
  );
}

function NerveSection({
  atlas,
  nerve,
  onPick,
}: {
  atlas: Atlas;
  nerve: CranialNerveDetail;
  onPick(id: string): void;
}) {
  const nuclei = (ids: string[]) => {
    const structures = ids.flatMap((id) => atlas.byId.get(id) ?? []);
    return structures.length > 0 && <Links structures={structures} onPick={onPick} />;
  };
  return (
    <Section title={`Cranial nerve ${nerve.number}`}>
      <dl>
        <Fact term="Fibers">{nerve.function_types}</Fact>
        <Fact term="Motor and parasympathetic nuclei">{nuclei(nerve.motor_or_parasympathetic_nuclei)}</Fact>
        <Fact term="Sensory nuclei">{nuclei(nerve.sensory_nuclei)}</Fact>
        <Fact term="Attaches at">{nerve.brainstem_attachment}</Fact>
        <Fact term="Leaves the skull through">{nerve.skull_exit}</Fact>
      </dl>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Links({ structures, onPick }: { structures: Structure[]; onPick(id: string): void }) {
  return (
    <ul className="links">
      {structures.map((structure) => (
        <li key={structure.id}>
          <button className="link" onClick={() => onPick(structure.id)}>
            {structure.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
