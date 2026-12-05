import type { ReactNode } from 'react';
import type { VaccineGroup } from '../domain/vaccines';

/**
 * Flat, rounded, monochrome illustrations. Everything is drawn with
 * `currentColor` in three tones, so the glyphs follow the theme and can be
 * inverted by changing the text colour.
 */

const TAU = Math.PI * 2;
const polar = (r: number, a: number, cx = 24, cy = 24): [number, number] => [cx + r * Math.cos(a), cy + r * Math.sin(a)];

function ring(n: number, render: (a: number, i: number) => ReactNode, offset = 0) {
  return Array.from({ length: n }, (_, i) => render((i / n) * TAU + offset, i));
}

function Frame({ children, size = 44 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="currentColor" aria-hidden>
      {children}
    </svg>
  );
}

const GLYPHS: Record<VaccineGroup, ReactNode> = {
  // round virion, two kinds of surface proteins
  influenza: (
    <>
      {ring(12, (a, i) => {
        const [x1, y1] = polar(11, a);
        const [x2, y2] = polar(i % 2 ? 17 : 18.5, a);
        return (
          <g key={i}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            {i % 2 === 0 && <circle cx={x2} cy={y2} r="2.1" />}
          </g>
        );
      })}
      <circle cx="24" cy="24" r="11.5" />
      <circle cx="20.5" cy="20.5" r="3.2" fill="var(--bg)" opacity="0.28" />
    </>
  ),
  // crown of club-shaped spikes
  covid19: (
    <>
      {ring(9, (a, i) => {
        const [x1, y1] = polar(10, a);
        const [x2, y2] = polar(16.5, a);
        return (
          <g key={i}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
            <circle cx={x2} cy={y2} r="3" />
          </g>
        );
      }, 0.3)}
      <circle cx="24" cy="24" r="10.5" />
      <circle cx="21" cy="27" r="2" fill="var(--bg)" opacity="0.3" />
      <circle cx="27.5" cy="21" r="2.8" fill="var(--bg)" opacity="0.3" />
    </>
  ),
  // the tick itself
  tbe: (
    <>
      {[-1, 1].map((side) =>
        [0, 1, 2, 3].map((i) => {
          const y = 17 + i * 4.6;
          return (
            <path
              key={`${side}-${i}`}
              d={`M${24 + side * 7} ${y + 2} q${side * 7} ${i < 2 ? -4 : 2} ${side * 11} ${i < 2 ? -6 + i * 3 : 2 + i * 1.5}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.6"
            />
          );
        }),
      )}
      <ellipse cx="24" cy="27" rx="10" ry="12" />
      <path d="M19 15.5a5 5 0 0110 0v3h-10z" opacity="0.55" />
      <path d="M17.5 23.5a8 6 0 0113 0" fill="none" stroke="var(--bg)" strokeWidth="1.6" opacity="0.4" strokeLinecap="round" />
    </>
  ),
  // capsid inside an envelope, with the band the rash follows
  herpes_zoster: (
    <>
      <circle cx="24" cy="24" r="17" opacity="0.22" />
      {ring(10, (a, i) => {
        const [x, y] = polar(17, a);
        return <circle key={i} cx={x} cy={y} r="1.9" opacity="0.7" />;
      })}
      <path d="M24 13l9.5 5.5v11L24 35l-9.5-5.5v-11z" />
      <path d="M24 13v22M14.5 18.5L33.5 29.5M33.5 18.5L14.5 29.5" stroke="var(--bg)" strokeWidth="1.3" opacity="0.35" />
    </>
  ),
  // tetanus bacillus: a thick rod with its round "drumstick" spore and flagella,
  // laid on the diagonal so it fills the square like the round glyphs do
  dtp: (
    <g transform="rotate(-45 24 24)">
      {[13, 20, 27].map((x) => (
        <g key={x} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.55">
          <path d={`M${x} 16.5c-2-2.5 2-4 0-6.5`} />
          <path d={`M${x} 31.5c-2 2.5 2 4 0 6.5`} />
        </g>
      ))}
      <rect x="5" y="17" width="30" height="14" rx="7" opacity="0.6" />
      <circle cx="35" cy="24" r="10" />
      <circle cx="35" cy="24" r="4.2" fill="var(--bg)" opacity="0.28" />
    </g>
  ),
  // lancet-shaped pair in a capsule
  pneumococcal: (
    <>
      <rect x="5" y="12.5" width="38" height="23" rx="11.5" opacity="0.2" />
      <path d="M9 24c0-5 4-8 8-8 3.5 0 6 3.5 6.5 8-.5 4.5-3 8-6.5 8-4 0-8-3-8-8z" />
      <path d="M39 24c0-5-4-8-8-8-3.5 0-6 3.5-6.5 8 .5 4.5 3 8 6.5 8 4 0 8-3 8-8z" />
      <circle cx="15" cy="21.5" r="2" fill="var(--bg)" opacity="0.3" />
    </>
  ),
  // two kidney-shaped cocci facing each other
  meningococcal: (
    <>
      <circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="1 5" strokeLinecap="round" opacity="0.6" />
      <path d="M22 12.5c-7 0-11.5 5-11.5 11.5S15 35.5 22 35.5c-2.2-3.5-2.2-19.5 0-23z" />
      <path d="M26 12.5c7 0 11.5 5 11.5 11.5S33 35.5 26 35.5c2.2-3.5 2.2-19.5 0-23z" />
      <circle cx="16" cy="20" r="2" fill="var(--bg)" opacity="0.3" />
    </>
  ),
  // soft, irregular virion with stubby fusion proteins
  rsv: (
    <>
      {ring(11, (a, i) => {
        const r = 12.5 + (i % 3) * 1.3;
        const [x1, y1] = polar(r - 1, a);
        const [x2, y2] = polar(r + 4.5, a);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" opacity="0.55" />;
      }, 0.2)}
      <path d="M24 10c7-1 13 4 13.5 11.5S34 37 26 37.5 10.5 33 10.5 25 17 11 24 10z" />
      <path d="M18 26c2-4 5 3 7-1s4 2 6-1" fill="none" stroke="var(--bg)" strokeWidth="1.8" strokeLinecap="round" opacity="0.4" />
    </>
  ),
};

export function VaccineGlyph({ group, size }: { group: VaccineGroup; size?: number }) {
  return <Frame size={size}>{GLYPHS[group]}</Frame>;
}

/** The mark: a target, or a cell seen from above. Spins while the engine thinks. */
export function Mark({ size = 22, busy = false }: { size?: number; busy?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeDasharray={busy ? '10 6' : undefined}
        strokeLinecap="round"
        className={busy ? 'spin-slow' : undefined}
      />
      <circle cx="12" cy="12" r="3.4" fill="currentColor" />
    </svg>
  );
}

/** A vaccination booklet page, used by the sample scan. */
export function BookletArt({ className }: { className?: string }) {
  const rows = [0, 1, 2, 3, 4, 5, 6];
  return (
    <svg viewBox="0 0 300 380" className={className} aria-hidden>
      <rect x="6" y="6" width="288" height="368" rx="14" fill="var(--raised)" stroke="var(--line)" />
      <rect x="6" y="6" width="26" height="368" rx="13" fill="currentColor" opacity="0.08" />
      <text x="48" y="44" fontSize="13" fontWeight="700" fill="currentColor" letterSpacing="1.5">
        IMPFAUSWEIS
      </text>
      <text x="48" y="60" fontSize="8" fill="currentColor" opacity="0.5" letterSpacing="0.8">
        CERTIFICAT DE VACCINATION · CERTIFICATO DI VACCINAZIONE
      </text>
      <path d="M254 30v22M243 41h22" stroke="currentColor" strokeWidth="6" strokeLinecap="round" opacity="0.85" />
      <line x1="48" y1="76" x2="278" y2="76" stroke="currentColor" opacity="0.35" />
      {rows.map((i) => {
        const y = 104 + i * 38;
        const w = [58, 44, 62, 50, 66, 40, 54][i];
        return (
          <g key={i} stroke="currentColor" fill="none" strokeLinecap="round">
            <line x1="48" y1={y + 12} x2="278" y2={y + 12} opacity="0.14" />
            <path
              d={`M50 ${y}c5-7 9 6 14-1s8 5 13-2 9 6 ${w - 30} 0`}
              strokeWidth="1.8"
              opacity={i === 4 ? 0.3 : 0.8}
            />
            <path d={`M134 ${y}c4-5 7 5 11 0s7 4 11-1 8 5 22 0`} strokeWidth="1.6" opacity={i === 4 ? 0.25 : 0.6} />
            <circle cx="246" cy={y - 3} r="11" strokeWidth="1.4" opacity={i % 2 ? 0.25 : 0.45} />
            <path d={`M239 ${y - 2}c3-4 5 3 8-1s4 2 6 0`} strokeWidth="1.2" opacity="0.5" />
          </g>
        );
      })}
    </svg>
  );
}
