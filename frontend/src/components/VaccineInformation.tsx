import type { Target } from '../../../src/engine/types';
import { motion, useReducedMotion } from 'motion/react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DISPLAY_CODE, GROUP_OF } from '../domain/vaccines';
import { DICTS } from '../i18n';
import { INFORMATION_COPY, VACCINE_INFORMATION } from '../i18n/vaccineInformation';
import type { Lang } from '../types';
import { VaccineGlyph } from './Glyphs';
import { Icon, IconButton, cx } from './ui';

export function VaccinePanel({ title, lang, reader = false, onClose, children }: {
  title: string;
  lang: Lang;
  reader?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reducedMotion = useReducedMotion();
  const desktop = window.matchMedia('(min-width: 64rem)').matches;
  const slide = !desktop && !reducedMotion;
  const hidden = { opacity: slide ? 1 : 0, y: slide ? '100%' : 0 };

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <motion.dialog
      ref={dialog}
      aria-labelledby={titleId}
      initial={hidden}
      animate={{ opacity: 1, y: 0 }}
      exit={hidden}
      transition={{ duration: reducedMotion ? 0 : slide ? 0.28 : 0.15, ease: [0.22, 1, 0.36, 1] }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className={cx(
        'fixed inset-0 m-auto h-dvh max-h-none w-full max-w-none overflow-hidden bg-surface p-0 text-fg backdrop:bg-black/65',
        reader && 'lg:h-[min(92dvh,62rem)] lg:w-[min(96vw,76rem)] lg:rounded-3xl lg:border lg:border-line',
      )}
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] lg:px-5">
          <IconButton
            onClick={onClose}
            aria-label={desktop && reader ? DICTS[lang].ui.close : INFORMATION_COPY[lang].back}
            autoFocus
            className={cx('size-11', reader && 'lg:order-last')}
          >
            {reader && <Icon.cross className="hidden lg:block" />}
            <Icon.arrow className={cx('rotate-180', reader && 'lg:hidden')} />
          </IconButton>
          <h2 id={titleId} className="min-w-0 flex-1 text-lg font-semibold leading-snug">{title}</h2>
        </header>
        <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          {children}
        </div>
      </div>
    </motion.dialog>,
    document.body,
  );
}

export function VaccineInfoPreview({ target, lang, onOpen }: { target: Target; lang: Lang; onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); onOpen(); }}
      className="flex w-full items-center gap-3 rounded-xl border border-line bg-bg/45 px-3.5 py-3 text-left hover:bg-raised"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{INFORMATION_COPY[lang].title}</span>
        <span className="mt-1 line-clamp-2 text-sm leading-snug text-muted">{VACCINE_INFORMATION[target][lang][0]}</span>
      </span>
      <Icon.chevron className="-rotate-90 shrink-0 text-muted" />
    </button>
  );
}

export function VaccineInfoReader({ target, lang, onClose }: { target: Target; lang: Lang; onClose: () => void }) {
  const information = VACCINE_INFORMATION[target];
  const [overview, protection] = information[lang];
  const copy = INFORMATION_COPY[lang];
  const t = DICTS[lang];

  return (
    <VaccinePanel title={copy.title} lang={lang} reader onClose={onClose}>
      <article className="mx-auto w-full max-w-[46rem] px-5 py-7 lg:px-8 lg:py-9">
        <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-raised">
          <VaccineGlyph group={GROUP_OF[target]} size={38} />
        </span>
        <h3 className="text-3xl font-semibold leading-tight tracking-tight">{t.vaccines[DISPLAY_CODE[target]].name}</h3>
        <p className="mt-4 text-base leading-relaxed text-muted">{overview}</p>
        <section className="mt-7 border-t border-line pt-6">
          <h4 className="text-lg font-semibold">{copy.protection}</h4>
          <p className="mt-2 text-base leading-relaxed text-muted">{protection}</p>
        </section>
        <section className="mt-7 border-t border-line pt-6">
          <h4 className="text-lg font-semibold">{t.ui.sources}</h4>
          <ul className="mt-2 divide-y divide-line">
            {information.sources.map((path) => (
              <li key={path}>
                <a
                  href={`https://www.bag.admin.ch${path}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3 rounded-lg py-3 text-sm font-medium hover:text-muted"
                >
                  <Icon.link className="shrink-0" />
                  {copy.publisher} · {sourceTopic(path, target, lang)}
                  <span className="text-xs uppercase text-muted">{path.slice(1, 3)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </VaccinePanel>
  );
}

const COMBINATION_TOPICS: Record<string, Record<Lang, string>> = {
  '/en/diphtheria': { en: 'Diphtheria', de: 'Diphtherie', fr: 'Diphtérie', it: 'Difterite' },
  '/de/tetanus-starrkrampf': { en: 'Tetanus', de: 'Tetanus', fr: 'Tétanos', it: 'Tetano' },
  '/de/keuchhusten-pertussis': { en: 'Whooping cough', de: 'Keuchhusten', fr: 'Coqueluche', it: 'Pertosse' },
};

function sourceTopic(path: string, target: Target, lang: Lang): string {
  return COMBINATION_TOPICS[path]?.[lang] ?? DICTS[lang].vaccines[DISPLAY_CODE[target]].short;
}
