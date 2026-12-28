import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { useAnki } from './anki';
import {
  type Atlas,
  LAYERS,
  type LayerId,
  highlightMeshes,
  isOverlapping,
  layerOf,
  structureForMesh,
} from './atlas';
import { CreditsDialog } from './components/CreditsDialog';
import { DetailPanel } from './components/DetailPanel';
import { LesionPanel, type ShownLesion } from './components/LesionPanel';
import { QuizPanel } from './components/QuizPanel';
import { Sidebar } from './components/Sidebar';
import { BRAIN_CUT, CORD_WIDTH, type Level, SliceBar } from './components/SliceBar';
import { Toolbar } from './components/Toolbar';
import { type Trace, TracePanel, stepMark } from './components/TracePanel';
import {
  type Quiz,
  type QuizMode,
  answer,
  createQuiz,
  isAnswered,
  isFinished,
  missedIds,
  nextQuestion,
  quizPool,
} from './quiz';
import { type Route, RouteBuilder } from './routeGeometry';
import { type Lesion, lesionLook } from './lesion';
import { type Hemisphere, traceLook, traceSteps } from './trace';
import type { Structure } from './types';
import { type EdgeLabels, type ViewName, Viewer } from './viewer';
import {
  DEFAULT_LAYERS,
  type Slice,
  appearance,
  createReducer,
  initialState,
  selectedMeshes,
  traceAppearance,
} from './viewState';

const VIEWS: { name: ViewName; label: string }[] = [
  { name: 'front', label: 'Front' },
  { name: 'back', label: 'Back' },
  { name: 'left', label: 'Left' },
  { name: 'right', label: 'Right' },
  { name: 'top', label: 'Top' },
  { name: 'bottom', label: 'Bottom' },
];

/** Layers small enough to fill the screen. The others include long nerves and vessels of the neck. */
const COMPACT_LAYERS: LayerId[] = ['deep', 'ventricles', 'cerebellum', 'brainstem', 'cord', 'senses'];

const cutAt = (center: Vector3): Slice => ({ axis: 'axial', position: center.y, flipped: false });

declare global {
  interface Window {
    /** Lets the click tests find where each structure is on screen. */
    neuroViewer?: Viewer;
  }
}

export function App({ atlas }: { atlas: Atlas }) {
  const anki = useAnki();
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
  // undefined: no quiz. null: choosing what to be quizzed on.
  const [quiz, setQuiz] = useState<Quiz | null | undefined>(undefined);
  const quizzing = quiz !== undefined;
  // undefined: not tracing. null: choosing a pathway.
  const [trace, setTrace] = useState<Trace | null | undefined>(undefined);
  const tracing = trace !== undefined;
  // undefined: no lesion mode. null: choosing a lesion.
  const [lesion, setLesion] = useState<ShownLesion | null | undefined>(undefined);
  /** A traced pathway or a lesion sets what the scene shows, so clicks change nothing. */
  const guided = tracing || lesion !== undefined;
  const isGuided = useRef(false);
  isGuided.current = guided;
  const routes = useRef<RouteBuilder | null>(null);
  const route = useRef<Route | null>(null);
  const onQuizClick = useRef<((mesh: string | null) => void) | null>(null);

  useEffect(() => {
    let created: Viewer;
    try {
      created = new Viewer(stage.current!, atlas, {
        onClick(mesh) {
          if (isGuided.current) return;
          if (dissecting.current) {
            if (mesh) dispatch({ type: 'remove-mesh', mesh });
            return;
          }
          if (onQuizClick.current) {
            onQuizClick.current(mesh);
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
    routes.current = new RouteBuilder(atlas, (mesh) => created.surfaceOf(mesh));
    window.neuroViewer = created;
    let current = true;
    void created.load('./models/', __MODEL_BYTES__).then(() => current && setLoaded(true));
    return () => {
      current = false;
      viewer.current = null;
      created.dispose();
    };
  }, [atlas]);

  useEffect(() => {
    if (lesion) {
      const look = lesionLook(atlas, lesion.lesion, lesion.side);
      viewer.current?.setAppearance(traceAppearance(atlas, look, true));
      return;
    }
    if (!trace) {
      viewer.current?.setAppearance(appearance(atlas, state));
      return;
    }
    const stops =
      trace.steps[trace.step]?.stops ??
      trace.steps.flatMap((step) => step.stops.filter((stop) => stop.mode !== 'show'));
    viewer.current?.setAppearance(traceAppearance(atlas, traceLook(atlas, stops, trace.start)));
  }, [atlas, state, trace, lesion]);
  useEffect(() => viewer.current?.setSlice(state.slice), [state.slice]);

  const picked = selectedMeshes(atlas, state.selection);

  function pick(id: string) {
    dispatch({ type: 'pick', id });
    setListOpen(false);
    viewer.current?.frameMeshes(selectedMeshes(atlas, { id, side: 'both', showRelated: false }));
  }

  function changeSlice(slice: Slice | null) {
    const turned = slice?.axis !== state.slice?.axis || slice?.flipped !== state.slice?.flipped;
    dispatch({ type: 'slice', slice });
    if (slice && turned) viewer.current?.faceSlice(slice);
  }

  /** Tracts and horns run the length of the cord and are told apart in cross-section. */
  function cordCut(layer: LayerId, target: string[]): Vector3 | null {
    const center = layer === 'cord' ? viewer.current?.centerOf('spinal_cord_cervical') : null;
    const isSegment = target.some((mesh) => mesh.startsWith('spinal_cord_'));
    return center && !isSegment && viewer.current?.reaches(target, center.y) ? center : null;
  }

  function showQuestion(next: Quiz, previous: Quiz | null) {
    setQuiz(next);
    if (isFinished(next)) {
      dispatch({ type: 'show-all' });
      dispatch({ type: 'clear' });
      viewer.current?.resetCamera();
      return;
    }
    const { id, layer } = next.questions[next.index];
    const target = highlightMeshes(atlas, id);
    if (next.mode === 'name') {
      const context = LAYERS.map((l) => l.id).filter((l) => DEFAULT_LAYERS[l] || l === layer);
      dispatch({ type: 'set-scene', layers: context, faded: [], pickId: id });
      viewer.current?.frameMeshes(target);
      return;
    }
    const inLayer = Object.keys(atlas.meshes).filter(
      (mesh) => layerOf(atlas, mesh) === layer && !isOverlapping(atlas, mesh),
    );
    // Cortex folds around itself, so there it stays solid and can be dissected.
    const faded = layer === 'cortex' ? [] : (viewer.current?.wrappersOf(target, inLayer) ?? []);
    const cut = cordCut(layer, target);
    dispatch({ type: 'set-scene', layers: [layer], faded, slice: cut && cutAt(cut) });
    if (cut) viewer.current?.frameCut(cut, CORD_WIDTH);
    else if (COMPACT_LAYERS.includes(layer)) viewer.current?.frameMeshes(inLayer);
    else if (previous?.questions[previous.index]?.layer !== layer) viewer.current?.resetCamera();
  }

  function giveAnswer(id: string | null) {
    if (!quiz || isFinished(quiz) || isAnswered(quiz)) return;
    setQuiz(answer(quiz, id));
    if (quiz.mode === 'find') {
      const question = quiz.questions[quiz.index];
      const target = highlightMeshes(atlas, question.id);
      const cut = cordCut(question.layer, target);
      dispatch({
        type: 'set-scene',
        layers: [question.layer],
        faded: [],
        pickId: question.id,
        slice: cut && cutAt(cut),
      });
      if (!cut) viewer.current?.frameMeshes(target);
    }
  }

  function startQuiz(mode: QuizMode, targets: Structure[]) {
    showQuestion(createQuiz(atlas, mode, targets), null);
  }

  function leaveQuiz() {
    setQuiz(undefined);
    dispatch({ type: 'show-all' });
    dispatch({ type: 'clear' });
    viewer.current?.resetCamera();
  }

  onQuizClick.current = quizzing
    ? (mesh) => {
        if (mesh && quiz?.mode === 'find') giveAnswer(structureForMesh(atlas, mesh)?.id ?? null);
      }
    : null;

  function clearForGuide() {
    if (state.dissecting) dispatch({ type: 'toggle-dissect' });
    dispatch({ type: 'clear' });
    dispatch({ type: 'slice', slice: null });
    viewer.current?.setRoute(null);
    route.current = null;
    setListOpen(false);
    setTrace(undefined);
    setLesion(undefined);
  }

  function chooseTrace() {
    clearForGuide();
    setTrace(null);
  }

  function chooseLesion() {
    clearForGuide();
    setLesion(null);
  }

  function showLesion(shown: Lesion, side: Hemisphere) {
    clearForGuide();
    setLesion({ lesion: shown, side });
    const { solid, tint } = lesionLook(atlas, shown, side);
    viewer.current?.frameMeshes([...solid, ...tint]);
  }

  function showRoute(next: Trace) {
    route.current = routes.current!.build(next.steps, next.start);
    viewer.current?.setRoute(
      route.current,
      next.steps.map((_, index) => stepMark(next.steps, index)),
    );
    viewer.current?.setRouteStep(next.step);
    setTrace(next);
  }

  /** Frames one step of the pathway, or all of it for -1. */
  function frameStep(step: number, turn = false) {
    const wanted = (index: number) => step === -1 || index === step;
    const { lines = [], markers = [] } = route.current ?? {};
    viewer.current?.framePoints(
      [
        ...lines.filter((line) => wanted(line.step)).flatMap((line) => line.points),
        ...markers.filter((marker) => marker.steps.some(wanted)).map((marker) => marker.point),
      ],
      turn ? 'front' : undefined,
    );
  }

  function openTrace(id: string, start: Hemisphere = 'left') {
    const tract = atlas.tracts.get(id);
    if (!tract) return;
    chooseTrace();
    showRoute({ tract, steps: traceSteps(tract), start, step: -1 });
    frameStep(-1, true);
  }

  function goToStep(step: number) {
    if (!trace || step < -1 || step >= trace.steps.length) return;
    setTrace({ ...trace, step });
    viewer.current?.setRouteStep(step);
    frameStep(step);
  }

  function startOn(start: Hemisphere) {
    if (!trace) return;
    showRoute({ ...trace, start });
    frameStep(trace.step);
  }

  function leaveGuide() {
    clearForGuide();
    viewer.current?.resetCamera();
  }

  function goToLevel(level: Level) {
    const center = level.mesh ? viewer.current?.centerOf(level.mesh) : new Vector3(0, BRAIN_CUT, 0.018);
    if (!center) return;
    dispatch({ type: 'slice', slice: cutAt(center) });
    viewer.current?.frameCut(center, level.width);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || creditsOpen) return;
      if ((event.target as HTMLElement).matches('input[type="search"], select')) return;
      if (guided) {
        if (event.key === 'Escape') leaveGuide();
        else if (event.key === 'ArrowRight' && trace) goToStep(trace.step + 1);
        else if (event.key === 'ArrowLeft' && trace) goToStep(trace.step - 1);
        return;
      }
      if (quizzing && event.key !== 'd' && event.key !== 'u') return;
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
  });

  const hovered = hover && !quizzing && structureForMesh(atlas, hover.mesh);
  const hoverSide = hover && atlas.meshes[hover.mesh].side;

  return (
    <div className={`app${state.selection || quizzing || guided ? ' has-selection' : ''}`}>
      <Sidebar
        atlas={atlas}
        open={listOpen}
        quizzing={quizzing}
        guided={guided}
        onTrace={chooseTrace}
        onLesion={chooseLesion}
        onQuiz={() => {
          dispatch({ type: 'clear' });
          setListOpen(false);
          setQuiz(null);
        }}
        layers={state.layers}
        selectedId={state.selection?.id ?? null}
        onPick={(id) => {
          if (guided) leaveGuide();
          pick(id);
        }}
        onToggleLayer={(layer) => dispatch({ type: 'toggle-layer', layer })}
        onClose={() => setListOpen(false)}
        onCredits={() => setCreditsOpen(true)}
      />

      <main className={`stage${state.dissecting ? ' dissecting' : ''}`}>
        <div className="canvas" ref={stage} />

        <div className="stage-top">
          <button className="list-button" onClick={() => setListOpen(true)}>
            {quizzing ? 'Layers' : 'Find a structure'}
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
            Some 3D models did not load ({failedPacks.join(', ').replaceAll('_', ' ')}). Reload the page to
            try again.
          </p>
        )}

        <div className="stage-bottom">
          {!guided && (state.dissecting || state.hidden.size > 0) && (
            <div className="dissect-bar" role="status">
              <span>
                {state.dissecting && 'Click a structure to remove it. '}
                {state.hidden.size > 0 && `${state.hidden.size} removed.`}
              </span>
              {state.hidden.size > 0 && (
                <button onClick={() => dispatch({ type: 'restore-hidden' })}>Put all back</button>
              )}
              {state.dissecting && <button onClick={() => dispatch({ type: 'toggle-dissect' })}>Done</button>}
            </div>
          )}
          {state.slice && <SliceBar slice={state.slice} onChange={changeSlice} onLevel={goToLevel} />}
          <Toolbar
            state={state}
            hasPicked={picked.length > 0}
            allFaded={picked.length > 0 && picked.every((mesh) => state.faded.has(mesh))}
            quizzing={quizzing}
            guided={guided}
            dispatch={dispatch}
            onZoom={() => viewer.current?.frameMeshes(picked)}
            onSlice={changeSlice}
          />
        </div>
      </main>

      {quizzing ? (
        <QuizPanel
          atlas={atlas}
          quiz={quiz}
          onStart={(setup) => startQuiz(setup.mode, quizPool(atlas, setup))}
          onAnswer={giveAnswer}
          onNext={() => quiz && showQuestion(nextQuestion(quiz), quiz)}
          onRetryMissed={() => {
            if (quiz)
              startQuiz(
                quiz.mode,
                missedIds(quiz).flatMap((id) => atlas.byId.get(id) ?? []),
              );
          }}
          onSetup={() => setQuiz(null)}
          onReview={(id) => {
            leaveQuiz();
            pick(id);
          }}
          onExit={leaveQuiz}
        />
      ) : tracing ? (
        <TracePanel
          atlas={atlas}
          trace={trace}
          ready={loaded}
          onOpen={(id) => openTrace(id)}
          onStep={goToStep}
          onStart={startOn}
          onChoose={() => {
            chooseTrace();
            viewer.current?.resetCamera();
          }}
          onDetails={(id) => {
            leaveGuide();
            pick(id);
          }}
          onExit={leaveGuide}
        />
      ) : lesion !== undefined ? (
        <LesionPanel
          atlas={atlas}
          shown={lesion}
          ready={loaded}
          onOpen={(shown) => showLesion(shown, lesion?.side ?? 'left')}
          onSide={(side) => lesion && showLesion(lesion.lesion, side)}
          onChoose={() => {
            chooseLesion();
            viewer.current?.resetCamera();
          }}
          onDetails={(id) => {
            leaveGuide();
            pick(id);
          }}
          onTrace={openTrace}
          onExit={leaveGuide}
        />
      ) : (
        <DetailPanel
          atlas={atlas}
          anki={anki}
          selection={state.selection}
          onPick={pick}
          onSide={(side) => dispatch({ type: 'side', side })}
          onTrace={loaded ? (id) => openTrace(id) : null}
          onLesion={loaded ? (shown) => showLesion(shown, 'left') : null}
          onToggleRelated={() => dispatch({ type: 'toggle-related' })}
          onClose={() => dispatch({ type: 'clear' })}
        />
      )}

      <CreditsDialog open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  );
}
