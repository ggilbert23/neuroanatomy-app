import type { Axis, Slice } from '../viewState';

/** Height of the first axial cut, through the thalamus and basal ganglia. */
export const BRAIN_CUT = 0.005;

/** Width of the cord with some room around it, in metres. */
export const CORD_WIDTH = 0.016;

export interface Level {
  label: string;
  /** The cord segment to cut through the middle of. The brain has none. */
  mesh?: string;
  /** Width to fit on screen, in metres. */
  width: number;
}

const LEVELS: Level[] = [
  { label: 'Brain', width: 0.16 },
  { label: 'Cervical cord', mesh: 'spinal_cord_cervical', width: CORD_WIDTH },
  { label: 'Thoracic', mesh: 'spinal_cord_thoracic', width: CORD_WIDTH },
  { label: 'Lumbar', mesh: 'spinal_cord_lumbar', width: CORD_WIDTH },
  { label: 'Sacral', mesh: 'spinal_cord_sacral', width: CORD_WIDTH },
];

/** Range of each axis in metres. Axial runs from the end of the cord to the top of the brain. */
const AXES: Record<
  Axis,
  { label: string; min: number; max: number; start: number; low: string; high: string }
> = {
  axial: { label: 'Axial', min: -0.54, max: 0.085, start: BRAIN_CUT, low: 'Inferior', high: 'Superior' },
  coronal: { label: 'Coronal', min: -0.1, max: 0.11, start: 0.015, low: 'Anterior', high: 'Posterior' },
  sagittal: { label: 'Sagittal', min: -0.072, max: 0.072, start: 0, low: 'Left', high: 'Right' },
};
const STEP = 0.001;

interface Props {
  slice: Slice;
  onChange(slice: Slice): void;
  onLevel(level: Level): void;
}

export function SliceBar({ slice, onChange, onLevel }: Props) {
  const axis = AXES[slice.axis];
  const move = (position: number) =>
    onChange({ ...slice, position: Math.min(Math.max(position, axis.min), axis.max) });
  return (
    <div className="slice-bar" role="group" aria-label="Cross-section">
      <div className="segmented">
        {(Object.keys(AXES) as Axis[]).map((name) => (
          <button
            key={name}
            aria-pressed={slice.axis === name}
            onClick={() => onChange({ axis: name, position: AXES[name].start, flipped: false })}
          >
            {AXES[name].label}
          </button>
        ))}
      </div>
      <div className="slice-range">
        <button aria-label={`Move 1 mm toward ${axis.low}`} onClick={() => move(slice.position - STEP)}>
          −
        </button>
        <span>{axis.low}</span>
        <input
          id="slice-position"
          type="range"
          aria-label="Slice position"
          min={axis.min}
          max={axis.max}
          step={STEP}
          value={slice.position}
          onChange={(event) => move(Number(event.target.value))}
        />
        <span>{axis.high}</span>
        <button aria-label={`Move 1 mm toward ${axis.high}`} onClick={() => move(slice.position + STEP)}>
          +
        </button>
      </div>
      <button onClick={() => onChange({ ...slice, flipped: !slice.flipped })}>Other side</button>
      {slice.axis === 'axial' && (
        <div className="levels">
          {LEVELS.map((level) => (
            <button key={level.label} onClick={() => onLevel(level)}>
              {level.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
