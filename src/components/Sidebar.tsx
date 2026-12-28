import { useMemo, useState } from 'react';
import { type Atlas, LAYERS, type LayerId, modelEntry, searchStructures } from '../atlas';
import type { ModelStatus, Structure } from '../types';

interface Props {
  atlas: Atlas;
  open: boolean;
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
  const { atlas, open, layers, selectedId, onPick, onToggleLayer, onClose, onCredits } = props;
  const [tab, setTab] = useState<'structures' | 'layers'>('structures');
  const [query, setQuery] = useState('');
  const [coreOnly, setCoreOnly] = useState(false);

  const pool = useMemo(
    () => atlas.structures.filter((s) => !coreOnly || s.priority === 'step1_core'),
    [atlas, coreOnly],
  );
  const results = useMemo(() => (query.trim() ? searchStructures(pool, query) : null), [pool, query]);
  const regions = useMemo(() => Map.groupBy(pool, (s) => s.region), [pool]);

  const row = (structure: Structure) => {
    const note = STATUS_NOTE[modelEntry(atlas, structure.id).status];
    return (
      <li key={structure.id}>
        <button
          className="structure-row"
          aria-current={structure.id === selectedId || undefined}
          onClick={() => onPick(structure.id)}
        >
          <span>{structure.name}</span>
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

      <div className="segmented">
        <button aria-pressed={tab === 'structures'} onClick={() => setTab('structures')}>
          Structures
        </button>
        <button aria-pressed={tab === 'layers'} onClick={() => setTab('layers')}>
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
          <div className="scroll-area">
            {results ? (
              results.length ? (
                <ul>{results.map(row)}</ul>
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
                  <ul>{structures.map(row)}</ul>
                </details>
              ))
            )}
          </div>
        </>
      )}

      <footer>
        <button className="link" onClick={onCredits}>
          Credits and licenses
        </button>
      </footer>
    </aside>
  );
}
