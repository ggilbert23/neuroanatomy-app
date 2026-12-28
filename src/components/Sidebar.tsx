import { useMemo, useState } from 'react';
import { useInstallButton } from '../desktop';
import { type Atlas, LAYERS, type LayerId, isSchematic, modelEntry, searchStructures } from '../atlas';
import { lectureName } from '../lectures';
import type { ModelStatus, Structure } from '../types';

interface Props {
  atlas: Atlas;
  open: boolean;
  /** Hides the names while a quiz is running. */
  quizzing: boolean;
  onQuiz(): void;
  /** True while a pathway or a lesion is shown. */
  guided: boolean;
  onTrace(): void;
  onLesion(): void;
  layers: Record<LayerId, boolean>;
  selectedId: string | null;
  onPick(id: string): void;
  onToggleLayer(layer: LayerId): void;
  onClose(): void;
  onCredits(): void;
}

const STATUS_NOTE: Partial<Record<ModelStatus, string>> = {
  missing: 'No model',
  inside_bigger_model: 'Part of larger',
};

export function Sidebar(props: Props) {
  const { atlas, open, quizzing, guided, layers, selectedId } = props;
  const { onPick, onQuiz, onTrace, onLesion, onToggleLayer, onClose, onCredits } = props;
  const installButton = useInstallButton();
  const [chosenTab, setTab] = useState<'structures' | 'layers'>('structures');
  const tab = quizzing ? 'layers' : guided ? 'structures' : chosenTab;
  const [query, setQuery] = useState('');
  const [coreOnly, setCoreOnly] = useState(false);
  const [lecture, setLecture] = useState('');

  const pool = useMemo(
    () =>
      atlas.structures.filter(
        (s) =>
          (!coreOnly || s.priority === 'step1_core') &&
          (!lecture || (lecture === 'any' ? s.lectures : s.lectures?.includes(lecture))),
      ),
    [atlas, coreOnly, lecture],
  );
  const results = useMemo(() => (query.trim() ? searchStructures(pool, query) : null), [pool, query]);
  const regions = useMemo(() => Map.groupBy(pool, (s) => s.region), [pool]);

  const row = (structure: Structure, found = false) => {
    const note =
      STATUS_NOTE[modelEntry(atlas, structure.id).status] ??
      (isSchematic(atlas, structure.id) ? 'Schematic' : undefined);
    return (
      <li key={structure.id}>
        <button
          className="structure-row"
          aria-current={structure.id === selectedId || undefined}
          onClick={() => onPick(structure.id)}
        >
          <span>
            {structure.name}
            {found && <small className="where">{structure.region}</small>}
          </span>
          {note && <small>{note}</small>}
        </button>
      </li>
    );
  };

  return (
    <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Find structures">
      <header>
        <h1>Neuroanatomy</h1>
        <button className="close" onClick={onClose}>
          Close
        </button>
      </header>

      {!quizzing && !guided && (
        <div className="activities">
          <button className="primary" onClick={onQuiz}>
            Quiz yourself
          </button>
          <button className="primary" onClick={onTrace}>
            Trace a pathway
          </button>
          <button className="primary" onClick={onLesion}>
            Explore a lesion
          </button>
        </div>
      )}

      <div className="segmented">
        <button disabled={quizzing} aria-pressed={tab === 'structures'} onClick={() => setTab('structures')}>
          Structures
        </button>
        <button disabled={guided} aria-pressed={tab === 'layers'} onClick={() => setTab('layers')}>
          Layers
        </button>
      </div>

      {tab === 'layers' ? (
        <div className="scroll-area">
          <p className="hint">Turn whole systems on or off.</p>
          <ul className="layers">
            {LAYERS.map((layer) => (
              <li key={layer.id}>
                <label>
                  <input
                    id={`layer-${layer.id}`}
                    type="checkbox"
                    checked={layers[layer.id]}
                    onChange={() => onToggleLayer(layer.id)}
                  />
                  <span className="swatch" style={{ background: layer.swatch }} />
                  {layer.name}
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <input
            id="structure-search"
            type="search"
            placeholder={`Search ${pool.length} structures`}
            aria-label="Search structures"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && results?.length) onPick(results[0].id);
            }}
          />
          <label className="core-filter">
            <input
              id="core-only"
              type="checkbox"
              checked={coreOnly}
              onChange={(event) => setCoreOnly(event.target.checked)}
            />
            Step 1 core only
          </label>
          {atlas.lectures.length > 0 && (
            <select
              id="lecture-filter"
              aria-label="Filter by lecture"
              value={lecture}
              onChange={(event) => setLecture(event.target.value)}
            >
              <option value="">All material</option>
              <option value="any">Everything in my lectures</option>
              {atlas.lectures.map((l) => (
                <option key={l.id} value={l.id}>
                  {lectureName(l)}
                </option>
              ))}
            </select>
          )}
          <div className="scroll-area">
            {results ? (
              results.length ? (
                <ul>{results.map((s) => row(s, true))}</ul>
              ) : (
                <p className="hint">
                  Nothing matches “{query}”.
                  {coreOnly && ' Try turning off “Step 1 core only”.'}
                </p>
              )
            ) : (
              [...regions].map(([region, structures]) => (
                <details key={region}>
                  <summary>
                    {region} <small>{structures.length}</small>
                  </summary>
                  <ul>{structures.map((s) => row(s))}</ul>
                </details>
              ))
            )}
          </div>
        </>
      )}

      <footer>
        {installButton && (
          <button className="link" onClick={installButton.press}>
            {installButton.label}
          </button>
        )}
        <button className="link" onClick={onCredits}>
          Credits and licenses
        </button>
      </footer>
    </aside>
  );
}
