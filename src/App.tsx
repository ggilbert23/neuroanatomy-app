import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { type Atlas, structureForMesh } from './atlas';
import { CreditsDialog } from './components/CreditsDialog';
import { DetailPanel } from './components/DetailPanel';
import { Sidebar } from './components/Sidebar';
import { BRAIN_CUT, type Level, SliceBar } from './components/SliceBar';
import { Toolbar } from './components/Toolbar';
import { type EdgeLabels, type ViewName, Viewer } from './viewer';
import { type Slice, appearance, createReducer, initialState, selectedMeshes } from './viewState';

const VIEWS: { name: ViewName; label: string }[] = [
  { name: 'front', label: 'Front' },
  { name: 'back', label: 'Back' },
  { name: 'left', label: 'Left' },
  { name: 'right', label: 'Right' },
  { name: 'top', label: 'Top' },
  { name: 'bottom', label: 'Bottom' },
];

declare global {
  interface Window {
    /** Lets the click tests find where each structure is on screen. */
    neuroViewer?: Viewer;
  }
}

export function App({ atlas }: { atlas: Atlas }) {
  const reducer = useMemo(() => createReducer(atlas), [atlas]);
  const [state, dispatch] = useReducer(reducer, initialState);
  const [progress, setProgress] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failedPacks, setFailedPacks] = useState<string[]>([]);
  const [hover, setHover] = useState<{ mesh: string; x: number; y: number } | null>(null);
  const [edges, setEdges] = useState<EdgeLabels | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const dissecting = useRef(false);
  dissecting.current = state.dissecting;

  useEffect(() => {
    let created: Viewer;
    try {
      created = new Viewer(stage.current!, atlas, {
        onClick(mesh) {
          if (dissecting.current) {
            if (mesh) dispatch({ type: 'remove-mesh', mesh });
            return;
          }
          const structure = mesh && structureForMesh(atlas, mesh);
          dispatch(structure ? { type: 'click-mesh', mesh, id: structure.id } : { type: 'clear' });
        },
        onHover: (mesh, x, y) => setHover(mesh ? { mesh, x, y } : null),
        onEdges: setEdges,
        onProgress: setProgress,
        onPackError: (pack) => setFailedPacks((packs) => [...packs, pack]),
      });
    } catch (error) {
      console.error(error);
      setWebglFailed(true);
      return;
    }
    viewer.current = created;
    window.neuroViewer = created;
    let current = true;
    void created.load('./models/', __MODEL_BYTES__).then(() => current && setLoaded(true));
    return () => {
      current = false;
      viewer.current = null;
      created.dispose();
    };
  }, [atlas]);

  useEffect(() => viewer.current?.setAppearance(appearance(atlas, state)), [atlas, state]);
  useEffect(() => viewer.current?.setSlice(state.slice), [state.slice]);

  const picked = selectedMeshes(atlas, state.selection);

  function pick(id: string) {
    dispatch({ type: 'pick', id });
    setListOpen(false);
    viewer.current?.frameMeshes(
      selectedMeshes(atlas, { id, side: 'both', showRelated: false }),
    );
  }

  function changeSlice(slice: Slice | null) {
    const turned = slice?.axis !== state.slice?.axis || slice?.flipped !== state.slice?.flipped;
    dispatch({ type: 'slice', slice });
    if (slice && turned) viewer.current?.faceSlice(slice);
  }

  function goToLevel(level: Level) {
    const center = level.mesh ? viewer.current?.centerOf(level.mesh) : new Vector3(0, BRAIN_CUT, 0.018);
    if (!center) return;
    dispatch({ type: 'slice', slice: { axis: 'axial', position: center.y, flipped: false } });
    viewer.current?.frameCut(center, level.width);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || creditsOpen) return;
      if ((event.target as HTMLElement).matches('input[type="search"]')) return;
      if (event.key === '/') {
        event.preventDefault();
        setListOpen(true);
        document.getElementById('structure-search')?.focus();
      } else if (event.key === 'Escape') dispatch({ type: dissecting.current ? 'toggle-dissect' : 'clear' });
      else if (event.key === 'd') dispatch({ type: 'toggle-dissect' });
      else if (event.key === 'h') dispatch({ type: 'hide' });
      else if (event.key === 'i') dispatch({ type: 'isolate' });
      else if (event.key === 't') dispatch({ type: 'fade' });
      else if (event.key === 'u') dispatch({ type: 'undo' });
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [creditsOpen]);

  const hovered = hover && structureForMesh(atlas, hover.mesh);
  const hoverSide = hover && atlas.meshes[hover.mesh].side;

  return (
    <div className={`app${state.selection ? ' has-selection' : ''}`}>
      <Sidebar
        atlas={atlas}
        open={listOpen}
        layers={state.layers}
        selectedId={state.selection?.id ?? null}
        onPick={pick}
        onToggleLayer={(layer) => dispatch({ type: 'toggle-layer', layer })}
        onClose={() => setListOpen(false)}
        onCredits={() => setCreditsOpen(true)}
      />

      <main className={`stage${state.dissecting ? ' dissecting' : ''}`}>
        <div className="canvas" ref={stage} />

        <div className="stage-top">
          <button className="list-button" onClick={() => setListOpen(true)}>
            Find a structure
          </button>
          <div className="views" role="group" aria-label="Camera view">
            {VIEWS.map(({ name, label }) => (
              <button key={name} onClick={() => viewer.current?.look(name)}>
                {label}
              </button>
            ))}
            <button onClick={() => viewer.current?.resetCamera()}>Reset view</button>
          </div>
        </div>

        {edges && (
          <div className="edges" aria-hidden="true">
            <span className="edge-top">{edges.top}</span>
            <span className="edge-bottom">{edges.bottom}</span>
            <span className="edge-left">{edges.left}</span>
            <span className="edge-right">{edges.right}</span>
          </div>
        )}

        {hover && hovered && (
          <div className="tooltip" style={{ left: hover.x, top: hover.y }}>
            {state.dissecting && 'Remove '}
            {hovered.name}
            {hoverSide !== 'midline' && <span> ({hoverSide})</span>}
          </div>
        )}

        {webglFailed && (
          <p className="notice" role="alert">
            This browser could not start 3D graphics. Try the latest Chrome or Safari.
          </p>
        )}
        {!loaded && !webglFailed && (
          <div className="loading" role="status">
            <label htmlFor="load-progress">Loading 3D models, {Math.round(progress * 100)}%</label>
            <progress id="load-progress" value={progress} />
          </div>
        )}
        {failedPacks.length > 0 && (
          <p className="notice" role="alert">
            Some 3D models did not load ({failedPacks.join(', ').replaceAll('_', ' ')}). Reload the
            page to try again.
          </p>
        )}

        <div className="stage-bottom">
          {(state.dissecting || state.hidden.size > 0) && (
            <div className="dissect-bar" role="status">
              <span>
                {state.dissecting && 'Click a structure to remove it. '}
                {state.hidden.size > 0 && `${state.hidden.size} removed.`}
              </span>
              {state.hidden.size > 0 && (
                <button onClick={() => dispatch({ type: 'restore-hidden' })}>Put all back</button>
              )}
              {state.dissecting && (
                <button onClick={() => dispatch({ type: 'toggle-dissect' })}>Done</button>
              )}
            </div>
          )}
          {state.slice && <SliceBar slice={state.slice} onChange={changeSlice} onLevel={goToLevel} />}
          <Toolbar
            state={state}
            hasPicked={picked.length > 0}
            allFaded={picked.length > 0 && picked.every((mesh) => state.faded.has(mesh))}
            dispatch={dispatch}
            onZoom={() => viewer.current?.frameMeshes(picked)}
            onSlice={changeSlice}
          />
        </div>
      </main>

      <DetailPanel
        atlas={atlas}
        selection={state.selection}
        onPick={pick}
        onSide={(side) => dispatch({ type: 'side', side })}
        onToggleRelated={() => dispatch({ type: 'toggle-related' })}
        onClose={() => dispatch({ type: 'clear' })}
      />

      <CreditsDialog open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  );
}
