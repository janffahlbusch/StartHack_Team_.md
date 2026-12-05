import { motion } from 'motion/react';
import { DICTS, forAudience, formatDate } from '../i18n';
import { useStore } from '../store';
import { LANGS, type Lang } from '../types';
import { Button, Icon, IconButton, cx } from './ui';

export const BRAND = 'Clara';

export function Header() {
  const screen = useStore((s) => s.screen);
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const theme = useStore((s) => s.theme);
  const date = useStore((s) => s.request.input.today ?? s.response?.evaluated_on);
  const setLang = useStore((s) => s.setLang);
  const setTheme = useStore((s) => s.setTheme);
  const requestFocus = useStore((s) => s.requestFocus);
  const reset = useStore((s) => s.reset);
  const goHome = useStore((s) => s.goHome);
  const t = DICTS[lang];

  return (
    <header className={cx('flex h-16 shrink-0 items-center gap-1 px-3 sm:gap-2 sm:px-5', screen !== 'home' && 'border-b border-line')}>
      {screen !== 'home' && (
        <button type="button" onClick={goHome} aria-label={t.ui.home} className="wordmark mr-1 shrink-0 rounded-lg text-[22px] sm:mr-2">
          {BRAND}
        </button>
      )}

      {screen === 'questionnaire' && (
        <button
          type="button"
          onClick={() => requestFocus('consultation_date')}
          title={t.params.consultation_date.label}
          className="hidden h-9 items-center rounded-full border border-line px-3.5 text-[13px] font-medium tabular-nums transition-colors hover:border-fg sm:flex"
        >
          {formatDate(date)}
        </button>
      )}
      {screen === 'results' && (
        <span className="text-[13px] tabular-nums text-muted">{formatDate(date)}</span>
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

      <span className={screen === 'home' ? 'contents' : 'hidden sm:contents'}>
        <IconButton onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t.ui.theme} title={t.ui.theme}>
          {theme === 'dark' ? <Icon.sun /> : <Icon.moon />}
        </IconButton>
      </span>
      {screen !== 'home' && (
        <Button size="sm" variant="solid" onClick={reset} aria-label={forAudience(t.ui.newPatient, audience)} className="ml-1 shrink-0">
          <Icon.refresh width={13} height={13} />
          <span className="hidden sm:inline">{forAudience(t.ui.newPatient, audience)}</span>
        </Button>
      )}
    </header>
  );
}
