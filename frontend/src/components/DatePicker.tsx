import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { maskDate, parseDate, yearsBetween, type ParsedDate } from '../domain/parse';
import { DICTS, fmt, formatDate, formatLongDate } from '../i18n';
import type { Lang } from '../types';
import { Icon, cx } from './ui';

type View = 'days' | 'months' | 'years';

const LOCALES: Record<Lang, string> = { en: 'en-GB', de: 'de-CH', fr: 'fr-CH', it: 'it-CH' };
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Type a date (dd.mm.yyyy, the dots are added for you) or pick it in the
 * calendar. Picking a year, then a month, then a day is three clicks, which
 * matters for birth dates.
 */
export function DatePicker({
  lang,
  today,
  value,
  onChange,
  onSubmit,
  past = false,
  partial = false,
  initialView = 'days',
  showAge = false,
  defaultYear,
}: {
  lang: Lang;
  /** Consultation date, ISO. */
  today: string;
  /** Current text in the field. */
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  /** Dates after `today` cannot be picked. */
  past?: boolean;
  /** Typing "2016" or "11.2023" is accepted. */
  partial?: boolean;
  initialView?: View;
  showAge?: boolean;
  /** Year the calendar opens at when nothing is entered yet. */
  defaultYear?: number;
}) {
  const t = DICTS[lang];
  const parsed = parseDate(value, today, partial);
  const anchor = parsed?.iso ?? today;
  const [view, setView] = useState<View>(parsed ? 'days' : initialView);
  const [cursor, setCursor] = useState(() => ({
    y: parsed || !defaultYear ? Number(anchor.slice(0, 4)) : defaultYear,
    m: Number(anchor.slice(5, 7)),
  }));
  const inputRef = useRef<HTMLInputElement>(null);

  // Follow what is typed.
  useEffect(() => {
    if (parsed) setCursor({ y: Number(parsed.iso.slice(0, 4)), m: Number(parsed.iso.slice(5, 7)) });
  }, [parsed?.iso]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus the field; a prefilled date is selected so that typing replaces it.
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);

  const monthNames = useMemo(() => {
    const f = new Intl.DateTimeFormat(LOCALES[lang], { month: 'short', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => f.format(new Date(Date.UTC(2020, i, 1))));
  }, [lang]);
  const monthLong = useMemo(() => {
    const f = new Intl.DateTimeFormat(LOCALES[lang], { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => f.format(new Date(Date.UTC(2020, i, 1))));
  }, [lang]);
  const weekdays = useMemo(() => {
    const f = new Intl.DateTimeFormat(LOCALES[lang], { weekday: 'narrow', timeZone: 'UTC' });
    // 2024-01-01 is a Monday.
    return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2024, 0, 1 + i))));
  }, [lang]);

  const maxIso = past ? today : '2100-12-31';
  const maxYear = Number(maxIso.slice(0, 4));

  function pick(iso: string, precision: ParsedDate['precision'] = 'day') {
    onChange(formatDate(iso, precision));
    inputRef.current?.focus({ preventScroll: true });
  }

  const preview = parsed ? (
    <>
      {parsed.precision === 'day' ? formatLongDate(parsed.iso, lang) : formatDate(parsed.iso, parsed.precision)}
      {showAge && parsed.iso <= today && (
        <span className="text-muted"> · {fmt(t.ui.yearsOld, { n: yearsBetween(parsed.iso, today) })}</span>
      )}
    </>
  ) : null;

  return (
    <div>
      <input
        ref={inputRef}
        value={value}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        placeholder={partial ? t.ui.datePartialPlaceholder : t.ui.datePlaceholder}
        onChange={(e) => {
          const raw = e.target.value;
          onChange(!partial && raw.length > value.length ? maskDate(raw) : raw);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSubmit();
          }
        }}
        className="h-16 w-full rounded-2xl border border-line bg-bg px-5 text-[28px] font-semibold tabular-nums tracking-tight placeholder:font-normal placeholder:text-faint focus:border-fg"
      />
      <div className="mt-2 h-5 px-1 text-[14px] font-medium">{preview}</div>

      <div className="mt-3 rounded-2xl border border-line p-3">
        <div className="mb-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setView(view === 'months' ? 'days' : 'months')}
            aria-label={t.ui.card.chooseMonth}
            className={cx('h-9 rounded-full px-3 text-[15px] font-semibold capitalize transition-colors hover:bg-raised', view === 'months' && 'bg-fg text-bg hover:bg-fg')}
          >
            {monthLong[cursor.m - 1]}
          </button>
          <button
            type="button"
            onClick={() => setView(view === 'years' ? 'days' : 'years')}
            aria-label={t.ui.card.chooseYear}
            className={cx('h-9 rounded-full px-3 text-[15px] font-semibold tabular-nums transition-colors hover:bg-raised', view === 'years' && 'bg-fg text-bg hover:bg-fg')}
          >
            {cursor.y}
          </button>
          <span className="flex-1" />
          {view !== 'years' && (
            <>
              <NavButton
                label={t.ui.card.prevMonth}
                onClick={() => setCursor((c) => (view === 'months' ? { ...c, y: c.y - 1 } : c.m === 1 ? { y: c.y - 1, m: 12 } : { ...c, m: c.m - 1 }))}
                flip
              />
              <NavButton
                label={t.ui.card.nextMonth}
                onClick={() =>
                  setCursor((c) =>
                    view === 'months' ? { ...c, y: Math.min(maxYear, c.y + 1) } : c.m === 12 ? { y: c.y + 1, m: 1 } : { ...c, m: c.m + 1 },
                  )
                }
              />
            </>
          )}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.12 }}
          >
            {view === 'years' && (
              <YearGrid
                cursorYear={cursor.y}
                maxYear={maxYear}
                selected={parsed ? Number(parsed.iso.slice(0, 4)) : null}
                onPick={(y) => {
                  setCursor((c) => ({ ...c, y }));
                  if (partial) pick(`${y}-01-01`, 'year');
                  setView('months');
                }}
              />
            )}
            {view === 'months' && (
              <div className="grid grid-cols-4 gap-1.5">
                {monthNames.map((name, i) => {
                  const iso = `${cursor.y}-${pad(i + 1)}-01`;
                  const disabled = iso > maxIso;
                  const on = parsed && parsed.iso.slice(0, 7) === iso.slice(0, 7);
                  return (
                    <Cell
                      key={name}
                      on={!!on}
                      disabled={disabled}
                      onClick={() => {
                        setCursor({ y: cursor.y, m: i + 1 });
                        if (partial) pick(iso, 'month');
                        setView('days');
                      }}
                      className="h-11 capitalize"
                    >
                      {name}
                    </Cell>
                  );
                })}
              </div>
            )}
            {view === 'days' && (
              <DayGrid
                y={cursor.y}
                m={cursor.m}
                weekdays={weekdays}
                today={today}
                maxIso={maxIso}
                selected={parsed?.precision === 'day' ? parsed.iso : null}
                onPick={(iso) => pick(iso)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function NavButton({ label, onClick, flip }: { label: string; onClick: () => void; flip?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-raised hover:text-fg"
    >
      <Icon.chevron width={15} height={15} className={flip ? 'rotate-90' : '-rotate-90'} />
    </button>
  );
}

function Cell({
  on,
  disabled,
  outline,
  onClick,
  className,
  children,
  dataKey,
}: {
  dataKey?: string;
  on: boolean;
  disabled?: boolean;
  outline?: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      data-key={dataKey}
      className={cx(
        'rounded-xl text-[14px] font-medium tabular-nums transition-colors disabled:pointer-events-none disabled:text-faint/50',
        on ? 'bg-fg text-bg' : 'hover:bg-raised',
        outline && !on && 'ring-1 ring-line ring-inset',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Every year from 1900 to the maximum in one scrollable grid, opened at the current year. */
function YearGrid({
  cursorYear,
  maxYear,
  selected,
  onPick,
}: {
  cursorYear: number;
  maxYear: number;
  selected: number | null;
  onPick: (y: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const years = Array.from({ length: maxYear - 1900 + 1 }, (_, i) => 1900 + i);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(`[data-key="${cursorYear}"]`);
    if (el && ref.current) ref.current.scrollTop = el.offsetTop - ref.current.clientHeight / 2 + el.clientHeight / 2;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className="scroll-quiet relative grid max-h-[232px] grid-cols-5 gap-1.5 overflow-y-auto">
      {years.map((y) => (
        <Cell key={y} dataKey={String(y)} on={y === selected} outline={y === cursorYear} onClick={() => onPick(y)} className="h-10">
          {y}
        </Cell>
      ))}
    </div>
  );
}

function DayGrid({
  y,
  m,
  weekdays,
  today,
  maxIso,
  selected,
  onPick,
}: {
  y: number;
  m: number;
  weekdays: string[];
  today: string;
  maxIso: string;
  selected: string | null;
  onPick: (iso: string) => void;
}) {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Sunday
  const offset = (first + 6) % 7; // Monday first
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return (
    <div className="grid grid-cols-7 gap-1">
      {weekdays.map((d, i) => (
        <div key={i} className="pb-1 text-center text-[11px] font-medium uppercase text-faint">
          {d}
        </div>
      ))}
      {Array.from({ length: offset }, (_, i) => (
        <span key={`e${i}`} />
      ))}
      {Array.from({ length: days }, (_, i) => {
        const iso = `${y}-${pad(m)}-${pad(i + 1)}`;
        return (
          <Cell key={iso} on={iso === selected} outline={iso === today} disabled={iso > maxIso} onClick={() => onPick(iso)} className="h-9">
            {i + 1}
          </Cell>
        );
      })}
    </div>
  );
}
