import { GlobalWorkerOptions, TextLayer, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import type { Source } from '../../../src/engine/types';
import { indexPdfQuotes } from '../domain/pdfQuote';
import { citedPage, pdfAsset, pdfRects } from '../domain/referenceDocuments';
import { fmt } from '../i18n';
import { REFERENCES } from '../i18n/references';
import type { Lang } from '../types';
import { Button, Icon, IconButton, cx } from './ui';
import './pdfPreview.css';

GlobalWorkerOptions.workerSrc = workerUrl;

type Box = { left: number; top: number; width: number; height: number };
type Highlight = Box & { active: boolean; id: string };

/** Convert matching character ranges into the boxes of their on-page glyphs. */
function quoteLocator(divs: HTMLElement[], frame: HTMLElement, repairKlvFont: boolean) {
  const nodes = divs.flatMap((div) => div.firstChild instanceof Text ? [div.firstChild] : []);
  const locate = indexPdfQuotes(nodes.map((node) => node.data), repairKlvFont);
  const origin = frame.getBoundingClientRect();
  return (quote: string): Box[] => {
    const range = window.document.createRange();
    return locate(quote).flatMap(({ first, last }) => {
      const boxes: Box[] = [];
      for (let i = first.run; i <= last.run; i++) {
        const node = nodes[i];
        range.setStart(node, i === first.run ? first.start : 0);
        range.setEnd(node, i === last.run ? last.end : node.length);
        for (const rect of range.getClientRects()) {
          if (rect.width && rect.height) boxes.push({
            left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height,
          });
        }
      }
      return boxes;
    });
  };
}

async function loadBytes(url: string, sha256: string | undefined, signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('PDF unavailable');
  const bytes = await response.arrayBuffer();
  if (sha256) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== sha256) throw new Error('PDF edition mismatch');
  }
  return new Uint8Array(bytes);
}

export default function PdfPreview({ passages, selected, lang }: { passages: Source[]; selected: Source; lang: Lang }) {
  const t = REFERENCES[lang];
  const asset = pdfAsset(selected);
  const url = asset?.url;
  const sha256 = asset?.sha256;
  const cited = citedPage(selected) ?? 1;
  const repairKlvFont = !!sha256 && selected.doc_id === 'D02';
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);
  const [navigation, setNavigation] = useState<{ id: string; page: number }>();
  const pageNumber = navigation?.id === selected.id ? navigation.page : cited;
  const goToPage = (page: number) => setNavigation({ id: selected.id, page });
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [rendered, setRendered] = useState<{ id: string; boxes: Highlight[]; page: number; zoom: number }>();
  const viewportBox = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => setNavigation(undefined), [selected.id]);

  useEffect(() => {
    setFailed(false);
    setDocument(undefined);
    if (!url) return;
    const abort = new AbortController();
    let task: PDFDocumentLoadingTask | undefined;
    void loadBytes(url, sha256, abort.signal).then(async (data) => {
      if (abort.signal.aborted) return;
      task = getDocument({ data });
      const pdf = await task.promise;
      if (!abort.signal.aborted) setDocument(pdf);
    }).catch(() => {
      if (!abort.signal.aborted) setFailed(true);
    });
    return () => {
      abort.abort();
      if (task) void task.destroy().catch(() => {});
    };
  }, [url, sha256]);

  useEffect(() => {
    const view = viewportBox.current;
    if (!view) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(view);
    return () => observer.disconnect();
  }, [failed, url]);

  useEffect(() => {
    const sheet = paper.current;
    const image = canvas.current;
    const textContainer = text.current;
    if (!document || !sheet || !image || !textContainer || !width) return;
    let disposed = false;
    let renderTask: RenderTask | undefined;
    let textLayer: TextLayer | undefined;
    setRendered(undefined);
    viewportBox.current?.scrollTo(0, 0);
    void (async () => {
      const page = await document.getPage(pageNumber);
      if (disposed) return;
      const native = page.getViewport({ scale: 1 });
      const view = page.getViewport({ scale: Math.min(width, 860) * zoom / native.width });
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      image.width = Math.ceil(view.width * pixelRatio);
      image.height = Math.ceil(view.height * pixelRatio);
      sheet.style.width = `${view.width}px`;
      sheet.style.height = `${view.height}px`;
      sheet.style.setProperty('--total-scale-factor', String(view.scale * view.userUnit));
      renderTask = page.render({ canvas: image, viewport: view, transform: [pixelRatio, 0, 0, pixelRatio, 0, 0] });
      const layer = new TextLayer({ textContentSource: page.streamTextContent(), viewport: view, container: textContainer });
      textLayer = layer;
      const searchable = layer.render().then(() => true, () => false);
      const [, hasText] = await Promise.all([renderTask.promise, searchable]);
      if (disposed) return;

      const locateQuote = hasText ? quoteLocator(layer.textDivs, sheet, repairKlvFont) : () => [];
      const boxes = passages.filter((passage) => citedPage(passage) === pageNumber).flatMap((passage) => {
        const rects = pdfRects(passage).map((rect) => {
          const [x1, y1] = view.convertToViewportPoint(rect[0], rect[1]);
          const [x2, y2] = view.convertToViewportPoint(rect[2], rect[3]);
          return { left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
        }).filter(({ left, top, width, height }) =>
          left >= -1 && top >= -1 && left + width <= view.width + 1 && top + height <= view.height + 1,
        );
        return (rects.length ? rects : locateQuote(passage.quote))
          .map((box, i) => ({ ...box, active: passage.id === selected.id, id: `${passage.id}-${i}` }));
      });
      setRendered({ id: selected.id, page: pageNumber, zoom, boxes });
    })().catch(() => {
      if (!disposed) setFailed(true);
    });
    return () => {
      disposed = true;
      renderTask?.cancel();
      textLayer?.cancel();
      textContainer.replaceChildren();
    };
  }, [document, pageNumber, passages, repairKlvFont, selected, width, zoom]);

  useEffect(() => {
    if (rendered) marker.current?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [rendered]);

  if (failed || !url) return (
    <div role="status" className="grid place-items-center border-b border-line px-5 py-3 text-sm text-muted md:flex-1 md:border-0">
      {t.unavailable}
    </div>
  );

  const current = rendered?.id === selected.id && rendered.page === pageNumber && rendered.zoom === zoom;
  const activeHighlight = current ? rendered.boxes.find((box) => box.active) : undefined;
  const unpositioned = current && pageNumber === citedPage(selected) && !activeHighlight;
  const changeZoom = (delta: number) => setZoom((level) => Math.min(2.5, Math.max(1, level + delta)));

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 border-b border-line px-3 py-1.5">
        <div className="flex items-center">
          <IconButton aria-label={t.previous} title={t.previous} onClick={() => goToPage(pageNumber - 1)} disabled={!document || pageNumber <= 1} className="disabled:opacity-30">
            <Icon.arrow className="rotate-180" />
          </IconButton>
          <span className="min-w-16 text-center font-mono text-xs tabular-nums" aria-live="polite">
            {document ? fmt(t.pageOf, { page: pageNumber, total: document.numPages }) : fmt(t.page, { page: pageNumber })}
          </span>
          <IconButton aria-label={t.next} title={t.next} onClick={() => goToPage(pageNumber + 1)} disabled={!document || pageNumber >= document.numPages} className="disabled:opacity-30">
            <Icon.arrow />
          </IconButton>
        </div>
        <div className="flex items-center">
          <IconButton aria-label={t.zoomOut} title={t.zoomOut} onClick={() => changeZoom(-0.25)} disabled={!document || zoom === 1} className="disabled:opacity-30">−</IconButton>
          <Button size="sm" variant="ghost" onClick={() => setZoom(1)} title={t.fit} disabled={!document}>
            {zoom === 1 ? t.fit : `${Math.round(zoom * 100)}%`}
          </Button>
          <IconButton aria-label={t.zoomIn} title={t.zoomIn} onClick={() => changeZoom(0.25)} disabled={!document || zoom >= 2.5} className="disabled:opacity-30"><Icon.plus /></IconButton>
        </div>
      </div>
      {pageNumber !== cited && <div className="flex justify-center border-b border-line px-3 py-1">
        <Button size="sm" variant="ghost" onClick={() => goToPage(cited)}>{t.backToPassage}</Button>
      </div>}
      {unpositioned && <p className="border-b border-line px-4 py-2 text-xs text-muted" role="status">{t.unpositioned}</p>}
      <div ref={viewportBox} className="scroll-quiet relative min-h-0 flex-1 overflow-auto bg-raised p-3">
        {!current && <p className="p-3 text-sm text-muted" role="status">{t.loading}</p>}
        <div ref={paper} className={cx('reference-paper relative mx-auto bg-white shadow-md', !current && 'invisible')}>
          <canvas ref={canvas} className="block size-full" aria-label={fmt(t.page, { page: pageNumber })} />
          <div ref={text} className="reference-text" />
          {current && rendered.boxes.map(({ id, active, ...box }) => (
            <span key={id} ref={id === activeHighlight?.id ? marker : undefined} aria-hidden="true"
              data-passage-highlight={active ? 'selected' : 'related'}
              className={cx('pointer-events-none absolute rounded-[2px]', active ? 'bg-amber-300/60 ring-1 ring-amber-600/80' : 'bg-amber-200/35')}
              style={box} />
          ))}
        </div>
      </div>
    </section>
  );
}
