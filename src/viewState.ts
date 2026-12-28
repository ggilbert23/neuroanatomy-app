import {
  type Atlas,
  type LayerId,
  highlightMeshes,
  isOverlapping,
  isSeeThrough,
  layerOf,
  relatedMeshes,
} from './atlas';
import { selectionOnSide } from './trace';

export type SideChoice = 'both' | 'left' | 'right';
export type Axis = 'axial' | 'coronal' | 'sagittal';

export interface Selection {
  id: string;
  side: SideChoice;
  /** The exact mesh that was clicked. Not set when the pick came from the list. */
  mesh?: string;
  showRelated: boolean;
}

export interface Slice {
  axis: Axis;
  /** Position along the axis, in metres. */
  position: number;
  flipped: boolean;
}

export interface Visibility {
  layers: Record<LayerId, boolean>;
  hidden: ReadonlySet<string>;
  faded: ReadonlySet<string>;
  isolated: ReadonlySet<string> | null;
}

export interface ViewState extends Visibility {
  selection: Selection | null;
  ghostOthers: boolean;
  /** While on, clicking a structure in the scene removes it. */
  dissecting: boolean;
  slice: Slice | null;
  past: Visibility[];
}

export type Action =
  | { type: 'click-mesh'; mesh: string; id: string }
  | { type: 'pick'; id: string }
  | { type: 'clear' }
  | { type: 'side'; side: SideChoice }
  | { type: 'toggle-related' }
  | { type: 'toggle-ghost' }
  | { type: 'toggle-layer'; layer: LayerId }
  | { type: 'hide' }
  | { type: 'toggle-dissect' }
  | { type: 'remove-mesh'; mesh: string }
  | { type: 'restore-hidden' }
  | { type: 'fade' }
  | { type: 'isolate' }
  | { type: 'undo' }
  | { type: 'show-all' }
  | { type: 'slice'; slice: Slice | null }
  | { type: 'set-scene'; layers: LayerId[]; faded: string[]; pickId?: string; slice?: Slice | null };

export const DEFAULT_LAYERS: Record<LayerId, boolean> = {
  cortex: true,
  deep: true,
  ventricles: true,
  cerebellum: true,
  brainstem: true,
  nerves: true,
  arteries: false,
  veins: false,
  tracts: false,
  cord: true,
  senses: true,
  meninges: false,
};

export const initialState: ViewState = {
  layers: DEFAULT_LAYERS,
  hidden: new Set(),
  faded: new Set(),
  isolated: null,
  selection: null,
  ghostOthers: false,
  dissecting: false,
  slice: null,
  past: [],
};

export function selectedMeshes(atlas: Atlas, selection: Selection | null): string[] {
  if (!selection) return [];
  const main = selection.mesh ? [selection.mesh] : highlightMeshes(atlas, selection.id);
  const related = selection.showRelated ? relatedMeshes(atlas, selection.id) : [];
  return selectionOnSide(atlas, selection.id, [...new Set([...main, ...related])], selection.side);
}

const snapshot = ({ layers, hidden, faded, isolated }: ViewState): Visibility => ({
  layers,
  hidden,
  faded,
  isolated,
});

function remember(state: ViewState, change: Partial<ViewState>): ViewState {
  return { ...state, ...change, past: [...state.past.slice(-49), snapshot(state)] };
}

export function createReducer(atlas: Atlas) {
  return function reduce(state: ViewState, action: Action): ViewState {
    const picked = selectedMeshes(atlas, state.selection);
    switch (action.type) {
      case 'click-mesh':
        return {
          ...state,
          selection: { id: action.id, mesh: action.mesh, side: 'both', showRelated: false },
        };
      case 'pick': {
        const selection: Selection = { id: action.id, side: 'both', showRelated: false };
        const wanted = selectedMeshes(atlas, selection);
        const next: Partial<ViewState> = { selection, ghostOthers: wanted.length > 0 };
        const blocked = state.isolated || wanted.some((m) => state.hidden.has(m) || state.faded.has(m));
        if (!blocked) return { ...state, ...next };
        const without = (set: ReadonlySet<string>) =>
          new Set([...set].filter((mesh) => !wanted.includes(mesh)));
        return remember(state, {
          ...next,
          isolated: null,
          hidden: without(state.hidden),
          faded: without(state.faded),
        });
      }
      case 'clear':
        return { ...state, selection: null, ghostOthers: false };
      case 'side': {
        if (!state.selection) return state;
        // Choosing a side means the whole structure on that side, not only the clicked piece.
        return { ...state, selection: { ...state.selection, mesh: undefined, side: action.side } };
      }
      case 'toggle-related':
        if (!state.selection) return state;
        return {
          ...state,
          selection: { ...state.selection, showRelated: !state.selection.showRelated },
        };
      case 'toggle-ghost':
        return { ...state, ghostOthers: !state.ghostOthers };
      case 'toggle-layer':
        return remember(state, {
          layers: { ...state.layers, [action.layer]: !state.layers[action.layer] },
        });
      case 'hide':
        if (!picked.length) return state;
        return remember(state, {
          hidden: new Set([...state.hidden, ...picked]),
          selection: null,
          ghostOthers: false,
        });
      case 'toggle-dissect':
        // Faded structures turn solid again, so there is something to peel away.
        return { ...state, dissecting: !state.dissecting, ghostOthers: false };
      case 'remove-mesh': {
        const removed = remember(state, { hidden: new Set([...state.hidden, action.mesh]) });
        // A highlighted target stays highlighted while the layers over it come off.
        return picked.includes(action.mesh) ? { ...removed, selection: null, ghostOthers: false } : removed;
      }
      case 'restore-hidden':
        return state.hidden.size ? remember(state, { hidden: new Set() }) : state;
      case 'fade': {
        if (!picked.length) return state;
        const faded = new Set(state.faded);
        const allFaded = picked.every((mesh) => faded.has(mesh));
        for (const mesh of picked) allFaded ? faded.delete(mesh) : faded.add(mesh);
        return remember(state, { faded });
      }
      case 'isolate':
        if (state.isolated) return remember(state, { isolated: null });
        if (!picked.length) return state;
        return remember(state, { isolated: new Set(picked), ghostOthers: false });
      case 'undo': {
        const previous = state.past.at(-1);
        return previous ? { ...state, ...previous, past: state.past.slice(0, -1) } : state;
      }
      case 'show-all':
        return {
          ...remember(state, snapshot(initialState)),
          ghostOthers: false,
          dissecting: false,
          slice: null,
        };
      case 'set-scene':
        return {
          ...initialState,
          layers: Object.fromEntries(
            Object.keys(initialState.layers).map((layer) => [
              layer,
              action.layers.includes(layer as LayerId),
            ]),
          ) as Record<LayerId, boolean>,
          faded: new Set(action.faded),
          slice: action.slice ?? null,
          selection: action.pickId ? { id: action.pickId, side: 'both', showRelated: false } : null,
          ghostOthers: action.pickId !== undefined,
        };
      case 'slice':
        return { ...state, slice: action.slice };
    }
  };
}

export type MeshLook = 'solid' | 'ghost' | 'none';

export interface MeshAppearance {
  look: MeshLook;
  selected: boolean;
  /** In lesion mode: the damaged piece itself, or a larger one shown around it. */
  lesion?: 'damaged' | 'around';
}

/** The scene while a pathway is traced or a lesion is shown: its pieces stand out and the rest is a faint outline. */
export function traceAppearance(
  atlas: Atlas,
  { solid, tint }: { solid: ReadonlySet<string>; tint: ReadonlySet<string> },
  forLesion = false,
): Map<string, MeshAppearance> {
  const result = new Map<string, MeshAppearance>();
  for (const name of Object.keys(atlas.meshes)) {
    const selected = solid.has(name) || tint.has(name);
    const context = DEFAULT_LAYERS[layerOf(atlas, name)] && !isOverlapping(atlas, name);
    result.set(name, {
      look: solid.has(name) ? 'solid' : selected || context ? 'ghost' : 'none',
      selected,
      ...(forLesion && selected && { lesion: solid.has(name) ? 'damaged' : 'around' }),
    });
  }
  return result;
}

/** What every mesh should look like right now. The 3D scene only follows this. */
export function appearance(atlas: Atlas, state: ViewState): Map<string, MeshAppearance> {
  const picked = new Set(selectedMeshes(atlas, state.selection));
  const result = new Map<string, MeshAppearance>();
  for (const name of Object.keys(atlas.meshes)) {
    const selected = picked.has(name);
    let look: MeshLook = 'solid';
    if (state.hidden.has(name)) {
      look = 'none';
    } else if (state.isolated) {
      if (!state.isolated.has(name)) look = 'none';
    } else if (!selected && (isOverlapping(atlas, name) || !state.layers[layerOf(atlas, name)])) {
      look = 'none';
    }
    if (look === 'solid') {
      if (state.faded.has(name) || isSeeThrough(atlas, name)) look = 'ghost';
      else if (state.ghostOthers && picked.size > 0 && !selected) look = 'ghost';
    }
    result.set(name, { look, selected });
  }
  return result;
}
