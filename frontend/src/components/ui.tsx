import type { ButtonHTMLAttributes, ReactNode, SVGProps } from 'react';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/**
 * True on devices with a mouse and keyboard. Text fields are focused on
 * their own only there: on a phone, focusing opens the on-screen keyboard,
 * which hides half of the card.
 */
export function prefersTyping(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line px-1 font-mono text-[10px] text-muted">
      {children}
    </kbd>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'solid' | 'outline' | 'ghost'; size?: 'sm' | 'md' };

export function Button({ variant = 'outline', size = 'md', className, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' ? 'h-8 px-3.5 text-[13px]' : 'h-10 px-5 text-sm',
        variant === 'solid' && 'bg-fg text-bg hover:opacity-85',
        variant === 'outline' && 'border border-line text-fg hover:border-fg',
        variant === 'ghost' && 'text-muted hover:bg-raised hover:text-fg',
        className,
      )}
      {...rest}
    />
  );
}

export function IconButton({ className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-raised hover:text-fg',
        className,
      )}
      {...rest}
    />
  );
}

/* ---- icons: 16px, 1.6 stroke, drawn to match the type weight ---------- */

const base = (p: SVGProps<SVGSVGElement>) => ({
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
});

export const Icon = {
  check: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M3 8.5l3.2 3L13 4.5" />
    </svg>
  ),
  cross: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  ),
  calendar: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M3 4.5h10v8.5H3zM3 7.5h10M5.5 2.5v3M10.5 2.5v3" />
    </svg>
  ),
  plus: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M8 3v10M3 8h10" />
    </svg>
  ),
  qr: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M2 2h4v4H2zM10 2h4v4h-4zM2 10h4v4H2zM10 10h1v1m3-1v4h-4" />
    </svg>
  ),
  scan: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M2.5 5.5v-2a1 1 0 011-1h2M10.5 2.5h2a1 1 0 011 1v2M13.5 10.5v2a1 1 0 01-1 1h-2M5.5 13.5h-2a1 1 0 01-1-1v-2M2.5 8h11" />
    </svg>
  ),
  sun: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <circle cx="8" cy="8" r="2.8" />
      <path d="M8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9" />
    </svg>
  ),
  moon: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M13.2 9.6A5.6 5.6 0 016.4 2.8a5.6 5.6 0 106.8 6.8z" />
    </svg>
  ),
  braces: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M5.5 2.5c-1.3 0-2 .6-2 1.8v1.9c0 .9-.5 1.5-1.3 1.8.8.3 1.3.9 1.3 1.8v1.9c0 1.2.7 1.8 2 1.8M10.5 2.5c1.3 0 2 .6 2 1.8v1.9c0 .9.5 1.5 1.3 1.8-.8.3-1.3.9-1.3 1.8v1.9c0 1.2-.7 1.8-2 1.8" />
    </svg>
  ),
  refresh: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M13 3.5v3h-3M3 12.5v-3h3" />
      <path d="M12.6 6.5A5 5 0 004 5.2L3 6.5M3.4 9.5A5 5 0 0012 10.8l1-1.3" />
    </svg>
  ),
  chevron: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M4 6l4 4 4-4" />
    </svg>
  ),
  warning: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.75v3.5m0 2.75h.01" />
    </svg>
  ),
  pencil: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M10.5 3l2.5 2.5L5.5 13H3v-2.5L10.5 3z" />
    </svg>
  ),
  arrow: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  ),
  play: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M5 3.5l7 4.5-7 4.5v-9z" />
    </svg>
  ),
  document: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M9 2H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6L9 2Z" />
      <path d="M9 2v4h4M6 9h4m-4 2h4" />
    </svg>
  ),
  link: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M6 3.5h-2.5v9h9V10M9 3h4v4M13 3L7.5 8.5" />
    </svg>
  ),
  download: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M8 2.5v7.5M4.75 6.75L8 10l3.25-3.25M3 13h10" />
    </svg>
  ),
};
