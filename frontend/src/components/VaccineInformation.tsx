import type { Source, Target, VaccinePlatform } from '../../../src/engine/types';
import { motion, useReducedMotion } from 'motion/react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { explain, patientSideEffects } from '../domain/patientExplainer';
import { referenceDocuments } from '../domain/referenceDocuments';
import { vaccineInfoView, type VaccineInfoPayload } from '../domain/vaccineInfo';
import { DISPLAY_CODE, GROUP_OF } from '../domain/vaccines';
import { DICTS, fmt, formatDate } from '../i18n';
import { PATIENT_COPY } from '../i18n/patientExplainer';
import { VACCINE_DETAIL_COPY } from '../i18n/vaccineDetails';
import { INFORMATION_COPY, PLATFORM_LABELS, VACCINE_INFORMATION, VACCINE_INFO_COPY } from '../i18n/vaccineInformation';
import { useStore } from '../store';
import type { Lang } from '../types';
import { VaccineGlyph } from './Glyphs';
import { DocumentLinks, type ReaderSelection } from './SourceReader';
import { Button, Icon, IconButton, cx } from './ui';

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

/** The vaccine information as its own card: name, a short overview, and a link into the reader. */
export function VaccineInfoPreview({ target, info, lang, onOpen }: {
  target: Target;
  info?: VaccineInfoPayload | null;
  lang: Lang;
  onOpen: () => void;
}) {
  const messages = useStore((s) => s.response?.infoMessages);
  const details = useMemo(() => info && vaccineInfoView(info, messages, lang), [info, messages, lang]);
  const overview = details?.disease.text;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); onOpen(); }}
      className="relative block w-full overflow-hidden rounded-3xl bg-fg px-5 pb-4 pt-5 text-left text-bg transition-opacity hover:opacity-90"
    >
      <span aria-hidden className="pointer-events-none absolute -right-5 -top-5 opacity-15">
        <VaccineGlyph group={GROUP_OF[target]} size={132} />
      </span>
      <span className="relative block max-w-[80%] text-[19px] font-semibold leading-snug tracking-tight">{DICTS[lang].vaccines[DISPLAY_CODE[target]].name}</span>
      {(overview || !info) && (
        <span lang={details?.contentLanguage ?? lang} className="relative mt-1.5 line-clamp-3 text-sm leading-relaxed opacity-75">{overview ?? VACCINE_INFORMATION[target][lang][0]}</span>
      )}
      <span className="relative mt-4 flex items-center justify-between text-[13px] font-semibold">
        {VACCINE_DETAIL_COPY[lang].readMore}
        <Icon.arrow />
      </span>
    </button>
  );
}

export function VaccineInfoReader({ target, info, lang, onOpenSources, onClose }: {
  target: Target;
  info?: VaccineInfoPayload | null;
  lang: Lang;
  onOpenSources: (selection: ReaderSelection) => void;
  onClose: () => void;
}) {
  const messages = useStore((s) => s.response?.infoMessages);
  const sources = useStore((s) => s.response?.sources);
  const result = useStore((s) => s.response?.results.find((item) => item.vaccine === target));
  const values = useStore((s) => s.values);
  const engine = useStore((s) => s.engine);
  const [showDetails, setShowDetails] = useState(false);
  const details = useMemo(() => info && vaccineInfoView(info, messages, lang), [info, messages, lang]);
  const why = engine === 'idle' ? explain(result, values, lang) : null;
  const effects = info && details ? patientSideEffects(info, details, lang) : null;
  const information = VACCINE_INFORMATION[target];
  const [overview, protection] = information[lang];
  const copy = INFORMATION_COPY[lang];
  const patient = PATIENT_COPY[lang];
  const infoCopy = VACCINE_INFO_COPY[lang];
  const t = DICTS[lang];

  return (
    <VaccinePanel title={copy.title} lang={lang} reader onClose={onClose}>
      <article className="mx-auto w-full max-w-[46rem] px-5 py-7 lg:px-8 lg:py-9" lang={lang}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-raised">
            <VaccineGlyph group={GROUP_OF[target]} size={38} />
          </span>
          {details && (
            <Button size="sm" onClick={() => setShowDetails((value) => !value)}>
              {showDetails ? patient.patientView : patient.fullDetails}
            </Button>
          )}
        </div>
        <h3 className="text-3xl font-semibold leading-tight tracking-tight">{t.vaccines[DISPLAY_CODE[target]].name}</h3>
        {showDetails && details ? <EngineInformation details={details} sources={sources} lang={lang} onOpenSources={onOpenSources} /> : (
          <>
            <p className="mt-4 text-base leading-relaxed text-muted">{overview}</p>
            {why ? (
              <section className="mt-6 rounded-2xl border border-line bg-bg/45 p-4">
                <h4 className="text-lg font-semibold">{why.due ? patient.why : patient.status}</h4>
                <p className="mt-2 text-base leading-relaxed">{why.text}</p>
                {!!why.facts.length && <p className="mt-2 text-sm text-muted">{patient.basedOn} · {why.facts.join(' · ')}</p>}
                <DocumentLinks compact documents={referenceDocuments(why.sources, sources)} lang={lang} onOpen={onOpenSources} />
              </section>
            ) : result && (
              <section className="mt-6 rounded-2xl border border-line bg-bg/45 p-4">
                <h4 className="text-lg font-semibold">{patient.status}</h4>
                <p className="mt-2 text-base leading-relaxed">{patient.unresolved}</p>
              </section>
            )}
            <section className="mt-7 border-t border-line pt-6">
              <h4 className="text-lg font-semibold">{copy.protection}</h4>
              <p className="mt-2 text-base leading-relaxed text-muted">{protection}</p>
            </section>
            <section className="mt-7 border-t border-line pt-6">
              <h4 className="text-lg font-semibold">{patient.sideEffects}</h4>
              {effects && (effects.common.length || effects.rare.length || effects.note) ? (
                <>
                  <div className="mt-2 space-y-3 text-sm leading-relaxed">
                    <SideEffectList title={patient.common} items={effects.common} lang={effects.language} />
                    <SideEffectList title={patient.rare} items={effects.rare} lang={effects.language} />
                    {effects.note && <p lang={effects.language} className="text-muted">{effects.note}</p>}
                  </div>
                  <DocumentLinks compact documents={referenceDocuments(effects.sources, sources)} lang={lang} onOpen={onOpenSources} />
                  {effects.translated && <p className="mt-2 text-xs text-muted">{patient.translated}</p>}
                  {effects.language !== lang && (
                    <p className="mt-2 text-xs text-muted">{fmt(infoCopy.contentLanguage, { language: effects.language === 'fr' ? infoCopy.french : infoCopy.german })}</p>
                  )}
                </>
              ) : <p className="mt-2 text-sm text-muted">{patient.effectsUnavailable}</p>}
            </section>
            <p className="mt-7 border-t border-line pt-6 text-sm leading-relaxed text-muted">{patient.decision}</p>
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
          </>
        )}
      </article>
    </VaccinePanel>
  );
}

function EngineInformation({ details, sources, lang, onOpenSources }: {
  details: ReturnType<typeof vaccineInfoView>;
  sources?: Record<string, Source>;
  lang: Lang;
  onOpenSources: (selection: ReaderSelection) => void;
}) {
  const copy = VACCINE_INFO_COPY[lang];
  const { disease, how, sideEffects, history, products, productsNote, productsRemark, contentLanguage } = details;
  const platforms = [...new Set(details.platforms)].flatMap((code) => {
    const label = PLATFORM_LABELS[code as VaccinePlatform]?.[lang];
    return label ? [label] : [];
  });
  const sectionSources = (ids: string[]) => (
    <DocumentLinks compact documents={referenceDocuments(ids, sources)} lang={lang} onOpen={onOpenSources} />
  );
  const swissAuthorisation = history.swissAuthorisation;
  const historySources = swissAuthorisation ? [...history.sources, swissAuthorisation.source] : history.sources;
  const textClass = 'mt-2 whitespace-pre-line text-base leading-relaxed text-muted';

  return (
    <div className="mt-4 space-y-6">
      {contentLanguage !== lang && (
        <p className="text-sm font-medium text-muted">{fmt(copy.contentLanguage, { language: contentLanguage === 'fr' ? copy.french : copy.german })}</p>
      )}
      {disease.text && (
        <InfoSection title={copy.disease}>
          <p lang={contentLanguage} className={textClass}>{disease.text}</p>
          {sectionSources(disease.sources)}
        </InfoSection>
      )}
      {!!platforms.length && (
        <InfoSection title={copy.type}>
          <ul className="mt-2 flex flex-wrap gap-2">
            {platforms.map((platform) => <li key={platform} className="rounded-full border border-line px-3 py-1 text-sm">{platform}</li>)}
          </ul>
        </InfoSection>
      )}
      {how.text && (
        <InfoSection title={copy.how}>
          <p lang={contentLanguage} className={textClass}>{how.text}</p>
          {sectionSources(how.sources)}
        </InfoSection>
      )}
      {!!(sideEffects.common.length || sideEffects.rare.length || sideEffects.note || sideEffects.seeDoctor) && (
        <InfoSection title={copy.sides}>
          <div className="mt-2 space-y-3 text-sm leading-relaxed">
            <SideEffectList title={copy.common} items={sideEffects.common} lang={contentLanguage} />
            <SideEffectList title={copy.rare} items={sideEffects.rare} lang={contentLanguage} />
            {sideEffects.note && <p lang={contentLanguage} className="text-muted">{sideEffects.note}</p>}
            {sideEffects.seeDoctor && (
              <div className="rounded-xl border border-line bg-raised p-3">
                <h5 className="font-semibold">{copy.seeDoctor}</h5>
                <p lang={contentLanguage} className="mt-1 text-muted">{sideEffects.seeDoctor}</p>
              </div>
            )}
          </div>
          {sectionSources(sideEffects.sources)}
        </InfoSection>
      )}
      {(history.text || history.firstYear != null || swissAuthorisation) && (
        <InfoSection title={copy.history}>
          {history.text && <p lang={contentLanguage} className={textClass}>{history.text}</p>}
          {(history.firstYear != null || swissAuthorisation) && (
            <dl className="mt-3 space-y-1 text-sm">
              {history.firstYear != null && <div><dt className="inline text-muted">{copy.firstYear} · </dt><dd className="inline">{history.firstYear}</dd></div>}
              {swissAuthorisation && <div><dt className="inline text-muted">{copy.swissAuthorisation} · </dt><dd className="inline">{formatDate(swissAuthorisation.date)}</dd></div>}
            </dl>
          )}
          {sectionSources(historySources)}
        </InfoSection>
      )}
      {(products.length > 0 || productsRemark?.text) && (
        <InfoSection title={copy.products}>
          {productsNote && <p lang={contentLanguage} className="mt-2 text-sm leading-relaxed text-muted">{productsNote}</p>}
          {productsRemark?.text && (
            <>
              <p lang={contentLanguage} className={textClass}>{productsRemark.text}</p>
              {sectionSources(productsRemark.sources)}
            </>
          )}
          <ul className="mt-2 divide-y divide-line">
            {products.map((product, index) => {
              const documents = 'source' in product ? referenceDocuments([product.source], sources) : [];
              return (
                <li key={`${product.name}-${index}`} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{product.name}</p>
                    {'holder' in product && <p className="mt-0.5 text-xs text-muted">{product.holder}</p>}
                  </div>
                  {!!documents.length && (
                    <IconButton
                      aria-haspopup="dialog"
                      aria-label={fmt(copy.productSource, { product: product.name })}
                      onClick={() => onOpenSources({ documents, index: 0 })}
                    ><Icon.document /></IconButton>
                  )}
                </li>
              );
            })}
          </ul>
        </InfoSection>
      )}
    </div>
  );
}

function InfoSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-5">
      <h4 className="text-lg font-semibold">{title}</h4>
      {children}
    </section>
  );
}

function SideEffectList({ title, items, lang }: { title: string; items: string[]; lang: Lang }) {
  if (!items.length) return null;
  return (
    <div>
      <h5 className="font-semibold">{title}</h5>
      <ul lang={lang} className="mt-1 list-disc space-y-1 pl-5 text-muted">
        {[...new Set(items)].map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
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
