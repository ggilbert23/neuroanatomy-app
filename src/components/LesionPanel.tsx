import { useEffect, useRef } from 'react';
import type { Atlas } from '../atlas';
import { type Lesion, lesionLook, lesionPathways, lesions, undivided } from '../lesion';
import type { Hemisphere } from '../trace';

export interface ShownLesion {
  lesion: Lesion;
  side: Hemisphere;
}

interface Props {
  atlas: Atlas;
  /** null while the person is choosing a lesion. */
  shown: ShownLesion | null;
  ready: boolean;
  onOpen(lesion: Lesion): void;
  onSide(side: Hemisphere): void;
  onChoose(): void;
  onDetails(id: string): void;
  onTrace(id: string, start: Hemisphere): void;
  onExit(): void;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function LesionPanel(props: Props) {
  const { shown, onExit, onChoose } = props;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [shown?.lesion]);
  return (
    <aside className="detail lesion" aria-label="Lesions" ref={panel}>
      <article>
        <div className="trace-top">
          {shown ? (
            <button className="link" onClick={onChoose}>
              All lesions
            </button>
          ) : (
            <span />
          )}
          <button onClick={onExit}>Leave lesions</button>
        </div>
        {shown ? <Show {...props} shown={shown} /> : <Choose {...props} />}
      </article>
    </aside>
  );
}

function Choose({ ready, onOpen }: Props) {
  return (
    <>
      <h2>Explore a lesion</h2>
      <p>Pick one to see where the damage is and which side of the body shows the signs.</p>
      {!ready && <p className="hint">Available when the 3D models have loaded.</p>}
      {[...Map.groupBy(lesions, (lesion) => lesion.group)].map(([group, members]) => (
        <section key={group}>
          <h3>{group}</h3>
          <ul className="pathways">
            {members.map((lesion) => (
              <li key={lesion.name}>
                <button className="structure-row" disabled={!ready} onClick={() => onOpen(lesion)}>
                  {lesion.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Show({ atlas, shown, onSide, onDetails, onTrace }: Props & { shown: ShownLesion }) {
  const { lesion, side } = shown;
  const other = side === 'left' ? 'right' : 'left';
  const whole = undivided(atlas, lesion, lesionLook(atlas, lesion, side));
  const [detailsId, detailsTitle] = lesion.details ?? [];
  const correlate = atlas.clinical[detailsId]?.correlates?.find((c) => c.title === detailsTitle);
  const name = (id: string) => atlas.byId.get(id)?.name ?? id;
  return (
    <>
      <header>
        <p className="trail">{lesion.group}</p>
        <h2>{lesion.name}</h2>
      </header>

      {lesion.oneSided && (
        <div className="segmented" role="group" aria-label="Side of the lesion">
          {(['left', 'right'] as const).map((choice) => (
            <button key={choice} aria-pressed={side === choice} onClick={() => onSide(choice)}>
              {capital(choice)} lesion
            </button>
          ))}
        </div>
      )}

      <section>
        <h3>Damaged</h3>
        <ul className="pieces">
          {lesion.damaged.map((id) => (
            <li key={id}>
              <button className="link" onClick={() => onDetails(id)}>
                {name(id)}
              </button>
            </li>
          ))}
        </ul>
        {lesion.note && <p className="model-note">{lesion.note}</p>}
        {whole.length > 0 && (
          <p className="model-note">
            The model does not split the {whole.join(' or ')} into left and right, so all of it is red.
            Picture the damage only on the {side}.
          </p>
        )}
      </section>

      <div className="signs">
        {lesion.oneSided ? (
          <>
            <Signs title={`${capital(side)}: same side as the lesion`} signs={lesion.signs} />
            <Signs title={`${capital(other)}: opposite side`} signs={lesion.oppositeSigns} opposite />
          </>
        ) : (
          <Signs title={lesion.extent} signs={lesion.signs} />
        )}
        {lesion.otherSigns.length > 0 && <Signs title="Also" signs={lesion.otherSigns} />}
      </div>

      {correlate && (
        <section>
          <h3>In more detail</h3>
          <p>{correlate.signs}</p>
          {correlate.side && (
            <p className="side">
              <b>Side:</b> {correlate.side}
            </p>
          )}
        </section>
      )}

      {lesion.pathways && (
        <section>
          <h3>Trace a pathway involved</h3>
          <ul className="links">
            {lesionPathways(lesion, side).map(({ id, start }) => (
              <li key={id + start}>
                <button className="link" onClick={() => onTrace(id, start)}>
                  {name(id)}
                  {lesion.oneSided && `, starting on the ${start}`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>Sources</h3>
        <ol className="sources">
          {lesion.sources.map((source) => (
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
        </ol>
      </section>
      <p className="model-note">
        The red piece shows the structure involved, not the exact size or edge of a real lesion.
        {lesion.within && ' Pale pieces around it are only for orientation.'}
      </p>
      <p className="disclaimer">For learning only, not for clinical use.</p>
    </>
  );
}

function Signs({ title, signs, opposite }: { title: string; signs: string[]; opposite?: boolean }) {
  if (!signs.length) return null;
  return (
    <section className={`step${opposite ? ' crossing' : ''}`}>
      <h3>{title}</h3>
      {signs.map((sign) => (
        <p key={sign}>{capital(sign)}</p>
      ))}
    </section>
  );
}
