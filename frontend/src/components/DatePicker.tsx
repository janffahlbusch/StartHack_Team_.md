import { motion } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type InputHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { maskDate, parseDate, yearsBetween } from '../domain/parse';
import { DICTS, fmt, formatDate, formatLongDate } from '../i18n';
import type { Lang } from '../types';
import { Icon, cx, prefersTyping } from './ui';

const LOCALES: Record<Lang, string> = { en: 'en-GB', de: 'de-CH', fr: 'fr-CH', it: 'it-CH' };
const pad = (n: number) => String(n).padStart(2, '0');
const FIRST_YEAR = 1900;

interface CalendarOptions {
  /** Consultation date, ISO. */
  today: string;
  /** Dates after `today` cannot be picked. */
  past?: boolean;
  /** Typing "2016" or "11.2023" is accepted, and the calendar offers "month only" and "year only". */
  partial?: boolean;
}

/** Typing digits adds the dots (dd.mm.yyyy); partial dates are typed freely. */
const typed = (raw: string, previous: string, partial: boolean) =>
  !partial && raw.length > previous.length ? maskDate(raw) : raw;

/**
 * The date question on a card: a large field to type the date and the
 * calendar right below it. Used for every date the app asks for.
 */
export function DatePicker({
  lang,
  value,
  onChange,
  onSubmit,
  showAge = false,
  ...options
}: CalendarOptions & {
  lang: Lang;
  /** Current text in the field. */
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  /** Show the age next to the long date (birth dates). */
  showAge?: boolean;
}) {
  const t = DICTS[lang];
  const { today, partial = false } = options;
  const parsed = parseDate(value, today, partial);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus the field; a prefilled date is selected so that typing replaces it.
  // Only with a real keyboard: on a phone the on-screen keyboard would cover the calendar.
  useEffect(() => {
    if (!prefersTyping()) return;
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);

  return (
    <div>
      <input
        ref={inputRef}
        value={value}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        placeholder={partial ? t.ui.datePartialPlaceholder : t.ui.datePlaceholder}
        onChange={(e) => onChange(typed(e.target.value, value, partial))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSubmit();
          }
        }}
        className="h-16 w-full rounded-2xl border border-line bg-bg px-5 text-[28px] font-semibold tabular-nums tracking-tight placeholder:font-normal placeholder:text-faint focus:border-fg"
      />
      <div className="mt-2 h-5 px-1 text-[14px] font-medium">
        {parsed && (
          <>
            {parsed.precision === 'day' ? formatLongDate(parsed.iso, lang) : formatDate(parsed.iso, parsed.precision)}
            {showAge && parsed.iso <= today && (
              <span className="text-muted"> · {fmt(t.ui.yearsOld, { n: yearsBetween(parsed.iso, today) })}</span>
            )}
          </>
        )}
      </div>
      <Calendar lang={lang} value={value} onChange={onChange} className="mt-3" {...options} />
    </div>
  );
}

/**
 * A small date field with the same calendar in a popover, for forms with
 * many dates (the booklet review).
 */
export function DateField({
  lang,
  value,
  onChange,
  className,
  inputClassName,
  today,
  past,
  partial = false,
  ...input
}: CalendarOptions &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'className' | 'defaultValue'> & {
    lang: Lang;
    value: string;
    onChange: (text: string) => void;
    /** Classes of the wrapper (layout). */
    className?: string;
    /** Classes of the text field. */
    inputClassName?: string;
  }) {
  const t = DICTS[lang];
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const WIDTH = 320;

  useLayoutEffect(() => {
    if (!open) return;
    function measure() {
      const r = wrapRef.current?.getBoundingClientRect();
      if (!r) return;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - WIDTH - 8));
      // Open upwards when there is clearly more room above.
      const below = window.innerHeight - r.bottom;
      setPlace(below < 380 && r.top > below ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
    }
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      const target = e.target as Node;
      if (!wrapRef.current?.contains(target) && !popRef.current?.contains(target)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={cx('relative', className)}>
      <input
        {...input}
        value={value}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(typed(e.target.value, value, partial))}
        className={cx('w-full pr-9', inputClassName)}
      />
      <button
        type="button"
        aria-label={t.ui.card.openCalendar}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cx(
          'absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-xl transition-colors hover:text-fg',
          open ? 'text-fg' : 'text-muted',
        )}
      >
        <Icon.calendar />
      </button>
      {open &&
        place &&
        createPortal(
          <motion.div
            ref={popRef}
            initial={{ opacity: 0, y: place.top !== undefined ? -4 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.12 }}
            style={{ position: 'fixed', left: place.left, top: place.top, bottom: place.bottom, width: WIDTH }}
            className="z-[70] rounded-2xl bg-bg shadow-[0_18px_50px_-12px_rgba(0,0,0,0.35)]"
          >
            <Calendar
              lang={lang}
              value={value}
              onChange={onChange}
              onDone={() => setOpen(false)}
              today={today}
              past={past}
              partial={partial}
              compact
            />
          </motion.div>,
          document.body,
        )}
    </div>
  );
}

/**
 * The calendar people know from any website: one month of days, arrows for
 * the previous and next month, and month and year dropdowns to jump far
 * (a birth date in 1938 is two dropdowns and a click away).
 */
function Calendar({
  lang,
  value,
  onChange,
  onDone,
  today,
  past = false,
  partial = false,
  compact = false,
  className,
}: CalendarOptions & {
  lang: Lang;
  value: string;
  onChange: (text: string) => void;
  /** Called after a date was picked. */
  onDone?: () => void;
  compact?: boolean;
  className?: string;
}) {
  const t = DICTS[lang];
  const parsed = parseDate(value, today, partial);
  const maxIso = past ? today : '2100-12-31';
  const maxYear = Number(maxIso.slice(0, 4));
  const maxMonth = maxIso.slice(0, 7);

  const anchor = parsed?.iso ?? today;
  const [cursor, setCursor] = useState({ y: Number(anchor.slice(0, 4)), m: Number(anchor.slice(5, 7)) });

  // Typing a date shows its month.
  useEffect(() => {
    if (parsed) setCursor({ y: Number(parsed.iso.slice(0, 4)), m: Number(parsed.iso.slice(5, 7)) });
  }, [parsed?.iso]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Show a month; months after the latest allowed one are not shown. */
  function show(y: number, m: number) {
    if (`${y}-${pad(m)}` > maxMonth) setCursor({ y: maxYear, m: Number(maxMonth.slice(5, 7)) });
    else setCursor({ y, m });
  }
  function shift(by: number) {
    const total = cursor.y * 12 + cursor.m - 1 + by;
    show(Math.floor(total / 12), (total % 12) + 1);
  }
  function choose(text: string) {
    onChange(text);
    onDone?.();
  }

  const months = useMemo(() => {
    const f = new Intl.DateTimeFormat(LOCALES[lang], { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => f.format(new Date(Date.UTC(2020, i, 1))));
  }, [lang]);
  const weekdays = useMemo(() => {
    const f = new Intl.DateTimeFormat(LOCALES[lang], { weekday: 'short', timeZone: 'UTC' });
    // 2024-01-01 is a Monday.
    return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2024, 0, 1 + i))).replace('.', '').slice(0, 2));
  }, [lang]);
  // Newest year first, as in most birth date menus.
  const years = Array.from({ length: maxYear - FIRST_YEAR + 1 }, (_, i) => maxYear - i);

  const first = new Date(Date.UTC(cursor.y, cursor.m - 1, 1)).getUTCDay(); // 0 = Sunday
  const offset = (first + 6) % 7; // Monday first
  const days = new Date(Date.UTC(cursor.y, cursor.m, 0)).getUTCDate();
  const selected = parsed?.precision === 'day' ? parsed.iso : null;
  const monthText = formatDate(`${cursor.y}-${pad(cursor.m)}-01`, 'month');
  const yearText = String(cursor.y);

  return (
    <div className={cx('rounded-2xl border border-line', compact ? 'p-2.5' : 'p-3', className)}>
      <div className="mb-2 flex items-center">
        <NavButton label={t.ui.card.prevMonth} onClick={() => shift(-1)} disabled={cursor.y === FIRST_YEAR && cursor.m === 1} flip />
        <div className="flex flex-1 items-center justify-center">
          <Dropdown label={t.ui.card.month} value={cursor.m} text={months[cursor.m - 1]} onChange={(m) => show(cursor.y, m)} className="capitalize">
            {months.map((name, i) => (
              <option key={name} value={i + 1} disabled={`${cursor.y}-${pad(i + 1)}` > maxMonth}>
                {name}
              </option>
            ))}
          </Dropdown>
          <Dropdown label={t.ui.card.year} value={cursor.y} text={yearText} onChange={(y) => show(y, cursor.m)} className="tabular-nums">
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Dropdown>
        </div>
        <NavButton label={t.ui.card.nextMonth} onClick={() => shift(1)} disabled={`${cursor.y}-${pad(cursor.m)}` >= maxMonth} />
      </div>

      <div className="grid grid-cols-7 gap-1">
        {weekdays.map((d, i) => (
          <div key={i} className="pb-1 text-center text-[11px] font-medium capitalize text-faint">
            {d}
          </div>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const iso = `${cursor.y}-${pad(cursor.m)}-${pad(i + 1)}`;
          const on = iso === selected;
          return (
            <button
              key={iso}
              type="button"
              disabled={iso > maxIso}
              onClick={() => choose(formatDate(iso))}
              aria-pressed={on}
              aria-label={formatDate(iso)}
              className={cx(
                'mx-auto flex items-center justify-center rounded-full text-[14px] font-medium tabular-nums transition-colors disabled:pointer-events-none disabled:text-faint',
                compact ? 'h-9 w-9' : 'h-10 w-10',
                on ? 'bg-fg text-bg' : 'hover:bg-raised',
                iso === today && !on && 'ring-1 ring-line ring-inset',
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      {partial && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-1 border-t border-line pt-2.5">
          <PartialButton compact={compact} on={value === monthText} onClick={() => choose(monthText)}>
            {t.ui.card.monthOnly} · <span className="capitalize">{months[cursor.m - 1]}</span> {cursor.y}
          </PartialButton>
          <PartialButton compact={compact} on={value === yearText} onClick={() => choose(yearText)}>
            {t.ui.card.yearOnly} · {cursor.y}
          </PartialButton>
        </div>
      )}
    </div>
  );
}

/**
 * A month or year picker. The visible text sits in a label as wide as the
 * current value; the native select lies invisibly on top. A bare select would
 * be as wide as its longest option ("September") and push the arrows out of
 * the calendar on a phone.
 */
function Dropdown({
  label,
  value,
  text,
  onChange,
  className,
  children,
}: {
  label: string;
  value: number;
  /** The current value as shown. */
  text: string;
  onChange: (n: number) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cx(
        'relative flex h-9 items-center gap-1 rounded-full border border-transparent px-2 text-[15px] font-semibold transition-colors hover:border-line has-[:focus-visible]:border-fg',
        className,
      )}
    >
      {text}
      <Icon.chevron width={12} height={12} className="text-muted" />
      <select
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        // 16px keeps iOS from zooming in when the picker opens.
        className="absolute inset-0 cursor-pointer appearance-none opacity-0 text-[16px]"
      >
        {children}
      </select>
    </span>
  );
}

function NavButton({ label, onClick, disabled, flip }: { label: string; onClick: () => void; disabled?: boolean; flip?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-raised hover:text-fg disabled:pointer-events-none disabled:opacity-30"
    >
      <Icon.chevron width={15} height={15} className={flip ? 'rotate-90' : '-rotate-90'} />
    </button>
  );
}

function PartialButton({ on, compact, onClick, children }: { on: boolean; compact: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cx(
        'h-8 whitespace-nowrap rounded-full border font-medium tabular-nums transition-colors',
        compact ? 'px-2.5 text-[11px]' : 'px-3 text-[12px]',
        on ? 'border-fg bg-fg text-bg' : 'border-line text-muted hover:border-fg hover:text-fg',
      )}
    >
      {children}
    </button>
  );
}
