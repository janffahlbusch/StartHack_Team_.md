import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Source } from '../../../src/engine/types';
import { citedPage, localizeDocument, pdfAsset, webUrl, type ReferenceDocument } from '../domain/referenceDocuments';
import { DICTS, fmt, formatDate } from '../i18n';
import { REFERENCES } from '../i18n/references';
import type { Lang } from '../types';
import { Icon, IconButton, cx } from './ui';

const PdfPreview = lazy(() => import('./PdfPreview'));

export interface ReaderSelection {
  documents: ReferenceDocument[];
  index: number;
}

export function DocumentLinks({ documents, lang, onOpen, compact = false }: {
  documents: ReferenceDocument[];
  lang: Lang;
  onOpen: (selection: ReaderSelection) => void;
  compact?: boolean;
}) {
  if (!documents.length) return null;
  const shown = documents.map((doc) => localizeDocument(doc, lang));
  return (
    <section className={cx("border-t border-line pt-3", compact ? "mt-3" : "px-4 pb-4")}>
      <h4 className="mb-2 text-xs font-semibold text-muted">{DICTS[lang].ui.sources}</h4>
      <ul className="divide-y divide-line">
        {shown.map((doc, index) => (
          <li key={doc.key}>
            <button type="button" onClick={() => onOpen({ documents, index })}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left text-sm font-medium hover:bg-raised">
              <Icon.document className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1 wrap-break-word">{doc.document}</span>
              <Icon.arrow className="shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SourceReader({ selection, lang, onClose }: { selection: ReaderSelection; lang: Lang; onClose: () => void }) {
  const [documentIndex, setDocumentIndex] = useState(selection.index);
  const [passageIndex, setPassageIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const copy = REFERENCES[lang];
  // French and Italian readers see the official BAG translation; the German reference stays beside it.
  const documents = useMemo(() => selection.documents.map((d) => localizeDocument(d, lang)), [selection.documents, lang]);
  const doc = documents[documentIndex];
  const passage = doc.passages[passageIndex];
  const original = webUrl(passage.pdf_url ?? passage.url ?? ('url' in passage.locator ? passage.locator.url : null));
  const page = citedPage(passage);
  const hasPreview = Boolean(pdfAsset(passage));
  const originalLink = original && page && new URL(original).pathname.toLowerCase().endsWith('.pdf')
    ? `${original.split('#')[0]}#page=${page}`
    : original;
  const cited = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = window.document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    cited.current?.scrollIntoView({ block: 'nearest' });
  }, [passageIndex, documentIndex]);

  return createPortal(
    <dialog ref={dialog} aria-labelledby="source-reader-title" onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="fixed inset-0 m-auto h-[100dvh] max-h-none w-full max-w-none overflow-hidden border-line bg-surface p-0 text-fg backdrop:bg-black/65 sm:h-[min(92dvh,62rem)] sm:w-[min(96vw,76rem)] sm:rounded-3xl sm:border">
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-start gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-muted">{copy.reader}</p>
            <h2 id="source-reader-title" className="mt-0.5 line-clamp-2 text-base font-semibold sm:text-lg">{doc.document}</h2>
            <p className="mt-0.5 text-xs text-muted">{[passage.publisher, passage.version, passage.date].filter(Boolean).join(' · ')}</p>
          </div>
          {originalLink && <a href={originalLink} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-line p-2 text-xs font-semibold hover:border-fg sm:px-3" title={copy.original}>
            <Icon.link /><span className="sr-only sm:not-sr-only">{copy.original}</span>
          </a>}
          <IconButton onClick={onClose} aria-label={DICTS[lang].ui.close}><Icon.cross /></IconButton>
        </header>
        {documents.length > 1 && (
          <div className="shrink-0 border-b border-line px-4 py-2 sm:px-5">
            <select value={documentIndex} aria-label={DICTS[lang].ui.sources}
              onChange={(event) => { setDocumentIndex(Number(event.target.value)); setPassageIndex(0); }}
              className="max-w-full rounded-lg border border-line bg-bg px-2 py-1.5 text-xs font-medium">
              {documents.map((item, i) => <option value={i} key={item.key}>{item.document}</option>)}
            </select>
          </div>
        )}
        <div className={cx('flex min-h-0 flex-1 flex-col md:flex-row', !hasPreview && 'md:justify-center')}>
          {hasPreview && (
            <Suspense fallback={<p className="flex-1 p-5 text-sm text-muted" role="status">{copy.loading}</p>}>
              <PdfPreview key={doc.key} passages={doc.passages} selected={passage} lang={lang} />
            </Suspense>
          )}
          <aside className={cx('flex min-h-0 min-w-0 flex-col gap-3 border-line bg-surface p-4', hasPreview
            // Phones: the passages sit above the PDF, which is hard to read at that width.
            ? 'max-md:order-first max-h-[60%] shrink-0 border-b md:max-h-none md:w-[min(34%,22rem)] md:border-b-0 md:border-l'
            : 'mx-auto w-full max-w-[46rem] flex-1 p-6')}>
            <section aria-label={copy.selectedPassage}
              className="scroll-quiet max-h-36 shrink-0 overflow-y-auto rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 md:max-h-[50%]">
              <div className="mb-1 flex justify-between gap-2 text-xs font-semibold">
                <h3>{copy.selectedPassage}</h3>
                <span className="shrink-0 text-muted">{sourceLocation(passage, lang)}</span>
              </div>
              <blockquote className="text-sm leading-relaxed">{passage.quote}</blockquote>
              {passage.reference && (
                <div className="mt-2 border-t border-amber-500/25 pt-2 text-xs">
                  <p className="font-semibold text-muted">{copy.germanReference} · {sourceLocation(passage.reference, lang)}</p>
                  <blockquote lang="de" className="mt-0.5 leading-relaxed text-muted">{passage.reference.quote}</blockquote>
                </div>
              )}
              {passage.underlying_source && (
                <p className="mt-2 text-xs text-muted">{[passage.underlying_source, passage.underlying_date].filter(Boolean).join(' · ')}</p>
              )}
            </section>
            {page && !hasPreview && <p className="text-xs text-muted">{copy.unavailable}</p>}
            {doc.passages.length > 1 && (
              <div className="scroll-quiet min-h-0 overflow-y-auto">
                <h3 className="mb-2 text-sm font-semibold">{copy.passages}</h3>
                <ol className="flex flex-col gap-2">
                  {doc.passages.map((item, i) => {
                    const selected = i === passageIndex;
                    return (
                      <li key={item.id} ref={selected ? cited : undefined}>
                        <button type="button" aria-pressed={selected} onClick={() => setPassageIndex(i)}
                          className={cx('block w-full rounded-xl border px-3 py-2 text-left hover:bg-raised', selected ? 'border-amber-500/45 bg-raised' : 'border-line')}>
                          <span className="flex items-start justify-between gap-2 text-xs font-medium text-muted">
                            <span>{item.section}</span>
                            <span className="shrink-0 rounded-full border border-line px-2 py-0.5">{sourceLocation(item, lang)}</span>
                          </span>
                          <span className="mt-1 line-clamp-2 text-sm leading-snug">{item.quote}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </aside>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

function sourceLocation({ locator }: Source, lang: Lang): string {
  const copy = REFERENCES[lang];
  if ('pdf_page' in locator) return fmt(copy.page, { page: locator.pdf_page });
  if ('sheet' in locator) return fmt(copy.table, { sheet: locator.sheet, row: locator.row });
  return formatDate(locator.retrieved);
}
