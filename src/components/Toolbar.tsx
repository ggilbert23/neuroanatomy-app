import type { Dispatch } from 'react';
import type { Action, Slice, ViewState } from '../viewState';

interface Props {
  state: ViewState;
  hasPicked: boolean;
  allFaded: boolean;
  quizzing: boolean;
  /** A traced pathway or a lesion sets what is shown, so only slicing makes sense. */
  guided: boolean;
  dispatch: Dispatch<Action>;
  onZoom(): void;
  onSlice(slice: Slice | null): void;
}

export function Toolbar({ state, hasPicked, allFaded, quizzing, guided, dispatch, onZoom, onSlice }: Props) {
  const slice = (
    <button
      aria-pressed={state.slice !== null}
      onClick={() => onSlice(state.slice ? null : { axis: 'coronal', position: 0.015, flipped: false })}
    >
      Slice
    </button>
  );
  if (guided) {
    return (
      <div className="toolbar" role="toolbar" aria-label="Viewing tools">
        {slice}
      </div>
    );
  }
  return (
    <div className="toolbar" role="toolbar" aria-label="Dissection tools">
      <button
        aria-pressed={state.dissecting}
        onClick={() => dispatch({ type: 'toggle-dissect' })}
        title="Click structures to remove them one by one. Shortcut: D"
      >
        Dissect
      </button>
      <button disabled={!hasPicked} onClick={() => dispatch({ type: 'hide' })} title="Shortcut: H">
        Hide
      </button>
      <button
        disabled={!hasPicked}
        aria-pressed={allFaded}
        onClick={() => dispatch({ type: 'fade' })}
        title="Make the selected structure transparent. Shortcut: T"
      >
        Transparent
      </button>
      <button
        disabled={!hasPicked && !state.isolated}
        aria-pressed={state.isolated !== null}
        onClick={() => dispatch({ type: 'isolate' })}
        title="Show only the selected structure. Shortcut: I"
      >
        Isolate
      </button>
      <button
        disabled={!hasPicked || state.isolated !== null}
        aria-pressed={hasPicked && state.ghostOthers}
        onClick={() => dispatch({ type: 'toggle-ghost' })}
        title="Make everything except the selected structure transparent"
      >
        Fade the rest
      </button>
      <button disabled={!hasPicked} onClick={onZoom}>
        Zoom to
      </button>
      <span className="divider" />
      {slice}
      <button disabled={!state.past.length} onClick={() => dispatch({ type: 'undo' })} title="Shortcut: U">
        Undo
      </button>
      {!quizzing && <button onClick={() => dispatch({ type: 'show-all' })}>Start over</button>}
    </div>
  );
}
