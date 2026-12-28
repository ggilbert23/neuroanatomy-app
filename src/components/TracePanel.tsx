import { useEffect, useRef } from 'react';
import { type Atlas, modelEntry } from '../atlas';
import { type Hemisphere, type Stop, type TraceStep, isExact, stopSides, traceableIds } from '../trace';
import type { TractDetail } from '../types';

export interface Trace {
  tract: TractDetail;
  steps: TraceStep[];
  start: Hemisphere;
  /** -1 shows the whole route. */
  step: number;
}

interface Props {
  atlas: Atlas;
  /** null while the person is choosing a pathway. */
  trace: Trace | null;
  ready: boolean;
  onOpen(id: string): void;
  onStep(step: number): void;
  onStart(side: Hemisphere): void;
  onChoose(): void;
  onDetails(id: string): void;
  onExit(): void;
}

const CROSSING_SUMMARY: Record<TractDetail['decussation']['crosses'], string> = {
  yes: 'Crosses the midline',
  no: 'Does not cross',
  partial: 'Reaches both sides',
  twice: 'Crosses twice',
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function TracePanel(props: Props) {
  const { trace, onExit } = props;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [trace?.tract, trace?.step]);
  return (
    <aside className="detail trace" aria-label="Trace a pathway" ref={panel}>
      <article>
        <div className="trace-top">
          {trace ? (
            <button className="link" onClick={props.onChoose}>
              All pathways
            </button>
          ) : (
            <span />
          )}
          <button onClick={onExit}>Stop tracing</button>
        </div>
        {trace ? <Walk {...props} trace={trace} /> : <Choose {...props} />}
      </article>
    </aside>
  );
}

function Choose({ atlas, ready, onOpen }: Props) {
  const tracts = traceableIds.flatMap((id) => atlas.byId.get(id) ?? []);
  return (
    <>
      <h2>Trace a pathway</h2>
      <p>Pick one and follow it neuron by neuron, including where it crosses.</p>
      {!ready && <p className="hint">Available when the 3D models have loaded.</p>}
      {[...Map.groupBy(tracts, (s) => s.region)].map(([region, group]) => (
        <section key={region}>
          <h3>{region}</h3>
          <ul className="pathways">
            {group.map(({ id, name }) => (
              <li key={id}>
                <button className="structure-row" disabled={!ready} onClick={() => onOpen(id)}>
                  <span>{name}</span>
                  {atlas.tracts.get(id)?.source_check !== 'checked' && <small>Partly confirmed</small>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Walk({ atlas, trace, onStep, onStart, onDetails }: Props & { trace: Trace }) {
  const { tract, steps, start, step } = trace;
  const current = steps[step];
  const name = atlas.byId.get(tract.id)?.name ?? tract.id;
  return (
    <>
      <header>
        <p className="trail">{current ? `Step ${step + 1} of ${steps.length}` : 'Whole route'}</p>
        <h2>{name}</h2>
      </header>

      <div className="segmented" role="group" aria-label="Side where the pathway starts">
        {(['left', 'right'] as const).map((side) => (
          <button key={side} aria-pressed={start === side} onClick={() => onStart(side)}>
            Start on the {side}
          </button>
        ))}
      </div>

      <div className="trace-nav">
        <button disabled={step < 0} onClick={() => onStep(step - 1)} title="Shortcut: left arrow">
          Back
        </button>
        <button
          className="primary"
          disabled={step >= steps.length - 1}
          onClick={() => onStep(step + 1)}
          title="Shortcut: right arrow"
        >
          {step < 0 ? 'Follow it step by step' : 'Next'}
        </button>
      </div>

      {tract.source_check !== 'checked' && (
        <p className="unconfirmed">
          <b>Only partly confirmed.</b> Parts of this pathway are not backed by the sources that were checked.
        </p>
      )}

      {current ? (
        <StepText atlas={atlas} step={current} start={start} onDetails={onDetails} />
      ) : (
        <Overview atlas={atlas} trace={trace} onDetails={onDetails} />
      )}

      <section>
        <h3>Steps</h3>
        <ol className="step-list">
          {steps.map(({ kind, title }, index) => (
            <li key={index}>
              <button aria-current={index === step ? 'step' : undefined} onClick={() => onStep(index)}>
                <span className={`badge ${kind}`}>{stepMark(steps, index)}</span>
                {title}
              </button>
            </li>
          ))}
        </ol>
        {current && (
          <button className="link" onClick={() => onStep(-1)}>
            Show the whole route
          </button>
        )}
      </section>

      {tract.uncertain.length > 0 && (
        <section>
          <h3>Not confirmed</h3>
          <ul>
            {tract.uncertain.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="model-note">
        The line is a schematic. It joins the structures in order. It is not a map of real nerve fibers.
      </p>
      <p className="disclaimer">
        For learning only, not for clinical use. This content has not been independently reviewed yet.
      </p>
    </>
  );
}

function Overview({
  atlas,
  trace: { tract },
  onDetails,
}: {
  atlas: Atlas;
  trace: Trace;
  onDetails(id: string): void;
}) {
  const { decussation } = tract;
  const site = decussation.site && decussation.site !== 'None' ? decussation.site : null;
  return (
    <section>
      <dl>
        <div>
          <dt>Carries</dt>
          <dd>{tract.carries}</dd>
        </div>
        <div>
          <dt>Starts</dt>
          <dd>{tract.origin}</dd>
        </div>
        <div>
          <dt>{CROSSING_SUMMARY[decussation.crosses]}</dt>
          <dd>{[site, decussation.detail].filter(Boolean).join('. ')}</dd>
        </div>
        <div>
          <dt>Side of the body</dt>
          <dd>{tract.side_relative_to_body}</dd>
        </div>
      </dl>
      {atlas.byId.has(tract.id) && (
        <button className="link wider" onClick={() => onDetails(tract.id)}>
          Function, clinical correlates and sources
        </button>
      )}
    </section>
  );
}

function StepText({
  atlas,
  step,
  start,
  onDetails,
}: {
  atlas: Atlas;
  step: TraceStep;
  start: Hemisphere;
  onDetails(id: string): void;
}) {
  const onLine = step.stops.filter((stop) => stop.mode !== 'show');
  const beside = step.stops.filter((stop) => stop.mode === 'show');
  const pieces = (stops: Stop[]) => (
    <ul className="pieces">
      {stops.map((stop, index) => (
        <li key={index}>
          <button className="link" onClick={() => onDetails(stop.id)}>
            {atlas.byId.get(stop.id)?.name}
          </button>{' '}
          <span className="cite">{sideLabel(stop, start)}</span>
          <PieceNote atlas={atlas} stop={stop} />
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <section className={`step ${step.kind}`} aria-live="polite">
        <h3>{step.title}</h3>
        <p>{step.text}</p>
      </section>
      {onLine.length > 0 && (
        <section>
          <h3>On the line</h3>
          {pieces(onLine)}
        </section>
      )}
      {beside.length > 0 && (
        <section>
          <h3>Also highlighted</h3>
          {pieces(beside)}
        </section>
      )}
      {step.stops.length === 0 && <p className="model-note">This step has no 3D piece in the model.</p>}
    </>
  );
}

function sideLabel(stop: Stop, start: Hemisphere): string {
  const sides = stopSides(stop.side, start);
  return capital(sides.length === 2 ? 'both sides' : sides[0]);
}

function PieceNote({ atlas, stop }: { atlas: Atlas; stop: Stop }) {
  const entry = modelEntry(atlas, stop.id);
  let note = '';
  if (entry.status === 'missing') note = 'No 3D model, so it is not shown.';
  else if (stop.part === stop.id) note = 'The line runs through it at a rough position.';
  else if (stop.part) note = `Too large to show whole. ${atlas.byId.get(stop.part)?.name} stands in for it.`;
  else if (!isExact(atlas, stop)) {
    const bigger = [entry.show ?? []]
      .flat()
      .map((id) => atlas.byId.get(id)?.name)
      .filter(Boolean);
    note = `No model of its own. ${
      bigger.length ? `Shown by the larger ${bigger.join(', ')}` : 'Shown by the larger piece around it'
    }, at a rough position.`;
  }
  return note ? <small>{note}</small> : null;
}

/** The mark shown both in the list and on the 3D line. */
export function stepMark(steps: TraceStep[], index: number): string {
  const { kind } = steps[index];
  if (kind === 'crossing') return '✕';
  if (kind === 'end') return 'End';
  return String(steps.slice(0, index + 1).filter((s) => s.kind === 'neuron').length);
}
