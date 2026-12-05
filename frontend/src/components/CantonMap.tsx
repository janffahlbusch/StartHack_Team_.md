import { useId, useState, type KeyboardEvent } from 'react';
import map from '../data/cantonMap.json';
import { CANTON_BY_CODE } from '../domain/vaccines';
import { cx } from './ui';

/**
 * The cantons of Switzerland as a flat outline map. Geometry: swiss-maps 2026
 * (swisstopo swissBOUNDARIES3D), simplified by scripts/build_canton_map.py.
 */

type CantonShape = { d: string; label: [number, number] };
const SHAPE_BY_CODE = map.cantons as unknown as Record<string, CantonShape>;
const SHAPES = Object.entries(SHAPE_BY_CODE);
const VIEW_BOX = map.viewBox.join(' ');

export function CantonMap({
  selected,
  suggested,
  active,
  matches,
  onPick,
  onHover,
}: {
  /** The canton already chosen, filled solid. */
  selected?: string | null;
  /** The canton used last time, outlined. */
  suggested?: string | null;
  /** The canton that Enter would pick (search hit or hover). */
  active?: string | null;
  /** When searching: the cantons that match. Others fade. */
  matches?: Set<string> | null;
  onPick: (code: string) => void;
  onHover: (code: string | null) => void;
}) {
  const clip = `canton-clip-${useId().replace(/[^\w-]/g, '')}`;
  const [focused, setFocused] = useState<string | null>(null);
  const ring = active ?? focused;

  function onKey(e: KeyboardEvent, code: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPick(code);
    }
  }

  return (
    <svg viewBox={VIEW_BOX} className="block h-auto w-full select-none" role="group" onMouseLeave={() => onHover(null)}>
      <defs>
        <clipPath id={clip}>
          {SHAPES.map(([code, s]) => <path key={code} d={s.d} />)}
        </clipPath>
      </defs>

      {SHAPES.map(([code, s]) => {
        const isSelected = code === selected;
        const faded = !!matches && !matches.has(code);
        return (
          <path
            key={code}
            d={s.d}
            role="button"
            tabIndex={0}
            aria-label={CANTON_BY_CODE[code]?.name ?? code}
            aria-pressed={isSelected}
            onClick={() => onPick(code)}
            onKeyDown={(e) => onKey(e, code)}
            onMouseEnter={() => onHover(code)}
            onFocus={() => setFocused(code)}
            onBlur={() => setFocused((f) => (f === code ? null : f))}
            strokeWidth={1.2}
            strokeLinejoin="round"
            className={cx(
              'cursor-pointer stroke-line outline-none transition-[fill,opacity] duration-150',
              isSelected ? 'fill-fg' : code === ring ? 'fill-raised' : 'fill-bg hover:fill-raised',
              faded && 'opacity-30',
            )}
          />
        );
      })}

      {/* Lakes, cut out of the cantons and clipped to the border. */}
      <path d={map.lakes} clipPath={`url(#${clip})`} className="pointer-events-none fill-surface" />

      {/* The outline of the active and the suggested canton, drawn on top of its neighbours. */}
      {suggested && suggested !== selected && SHAPE_BY_CODE[suggested] && (
        <path
          d={SHAPE_BY_CODE[suggested].d}
          strokeWidth={1.6}
          strokeDasharray="5 4"
          className="pointer-events-none fill-none stroke-muted"
        />
      )}
      {ring && ring !== selected && SHAPE_BY_CODE[ring] && (
        <path
          d={SHAPE_BY_CODE[ring].d}
          strokeWidth={2}
          strokeLinejoin="round"
          className="pointer-events-none fill-none stroke-fg"
        />
      )}

      {SHAPES.map(([code, s]) => (
        <text
          key={code}
          x={s.label[0]}
          y={s.label[1]}
          textAnchor="middle"
          dominantBaseline="central"
          aria-hidden
          className={cx(
            'pointer-events-none font-mono text-[17px] font-medium transition-opacity',
            code === selected ? 'fill-bg' : code === ring ? 'fill-fg' : 'fill-muted',
            matches && !matches.has(code) && 'opacity-30',
          )}
        >
          {code}
        </text>
      ))}
    </svg>
  );
}
