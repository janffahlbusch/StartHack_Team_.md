import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { PRESETS } from '../demo/presets';
import { DICTS, formatDate } from '../i18n';
import { useStore } from '../store';
import { LANGS, type Lang } from '../types';
import { Mark } from './Glyphs';
import { Button, Icon, IconButton, cx } from './ui';

export const BRAND = 'Piks';

export function Header() {
  const screen = useStore((s) => s.screen);
  const lang = useStore((s) => s.lang);
  const theme = useStore((s) => s.theme);
  const canton = useStore((s) => s.request.input.pharmacy_canton);
  const date = useStore((s) => s.request.input.today ?? s.response?.evaluated_on);
  const busy = useStore((s) => s.engine === 'loading');
  const setLang = useStore((s) => s.setLang);
  const setTheme = useStore((s) => s.setTheme);
  const requestFocus = useStore((s) => s.requestFocus);
  const reset = useStore((s) => s.reset);
  const goHome = useStore((s) => s.goHome);
  const setDataOpen = useStore((s) => s.setDataOpen);
  const t = DICTS[lang];

  return (
    <header className={cx('flex h-16 shrink-0 items-center gap-1 px-3 sm:gap-2 sm:px-5', screen !== 'home' && 'border-b border-line')}>
      {screen !== 'home' && (
        <button type="button" onClick={goHome} aria-label={t.ui.home} className="mr-1 flex shrink-0 items-center gap-2.5 rounded-lg sm:mr-2">
          <Mark size={24} busy={busy} />
          <span className="hidden text-[19px] font-bold tracking-[-0.04em] sm:inline">{BRAND}</span>
        </button>
      )}

      {screen === 'questionnaire' && (
        <>
          <button
            type="button"
            onClick={() => requestFocus('canton')}
            title={t.params.canton.label}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] font-semibold transition-colors hover:border-fg"
          >
            {canton || <span className="font-medium text-muted">{t.params.canton.label}</span>}
            <Icon.chevron width={12} height={12} className="text-muted" />
          </button>
          <button
            type="button"
            onClick={() => requestFocus('consultation_date')}
            title={t.params.consultation_date.label}
            className="hidden h-9 items-center rounded-full border border-line px-3.5 text-[13px] font-medium tabular-nums transition-colors hover:border-fg sm:flex"
          >
            {formatDate(date)}
          </button>
        </>
      )}
      {screen === 'results' && (
        <span className="text-[13px] tabular-nums text-muted">{canton} · {formatDate(date)}</span>
      )}
      <div className="flex-1" />

      <div className={cx('items-center rounded-full border border-line p-0.5 md:flex', screen === 'home' ? 'flex' : 'hidden')} role="group" aria-label={t.ui.language}>
        {LANGS.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLang(l)}
            aria-pressed={l === lang}
            title={DICTS[l].langName}
            className={cx(
              'relative h-7 rounded-full px-2.5 text-[12px] font-semibold uppercase transition-colors',
              l === lang ? 'text-bg' : 'text-muted hover:text-fg',
            )}
          >
            {l === lang && <motion.span layoutId="lang" className="absolute inset-0 rounded-full bg-fg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <span className="relative">{l}</span>
          </button>
        ))}
      </div>
      {screen !== 'home' && (
        <label className="relative flex h-9 shrink-0 items-center gap-1 rounded-full border border-line px-3 text-[12px] font-semibold uppercase transition-colors hover:border-fg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-fg md:hidden">
          <span aria-hidden="true">{lang}</span>
          <Icon.chevron width={10} height={10} className="text-muted" aria-hidden="true" />
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
            aria-label={t.ui.language}
            className="absolute inset-0 cursor-pointer appearance-none opacity-0"
          >
            {LANGS.map((l) => (
              <option key={l} value={l} lang={l}>
                {DICTS[l].langName}
              </option>
            ))}
          </select>
        </label>
      )}

      {screen === 'questionnaire' && (
        <>
          <DemoMenu />
          <span className="hidden sm:contents">
            <IconButton onClick={() => setDataOpen(true)} aria-label={t.ui.data} title={t.ui.data}>
              <Icon.braces />
            </IconButton>
          </span>
        </>
      )}
      <span className={screen === 'home' ? 'contents' : 'hidden sm:contents'}>
        <IconButton onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t.ui.theme} title={t.ui.theme}>
          {theme === 'dark' ? <Icon.sun /> : <Icon.moon />}
        </IconButton>
      </span>
      {screen !== 'home' && (
        <Button size="sm" variant="solid" onClick={reset} aria-label={t.ui.newPatient} className="ml-1 shrink-0">
          <Icon.refresh width={13} height={13} />
          <span className="hidden sm:inline">{t.ui.newPatient}</span>
        </Button>
      )}
    </header>
  );
}

function DemoMenu() {
  const lang = useStore((s) => s.lang);
  const loadPreset = useStore((s) => s.loadPreset);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const t = DICTS[lang];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <IconButton onClick={() => setOpen((o) => !o)} aria-label={t.ui.demoPatients} title={t.ui.demoPatients} aria-expanded={open}>
        <Icon.play />
      </IconButton>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-11 z-30 w-80 origin-top-right rounded-3xl border border-line bg-surface p-2 shadow-2xl"
          >
            <div className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">{t.ui.demoPatients}</div>
            {PRESETS.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  loadPreset(p);
                }}
                className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-[14px] font-medium transition-colors hover:bg-fg hover:text-bg"
              >
                <span className="font-mono text-[11px] opacity-50">{i + 1}</span>
                {t.ui.presets[p.id as keyof typeof t.ui.presets]}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
