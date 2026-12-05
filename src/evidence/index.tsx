// Citation evidence UI: chip → zoomed snippet popover → full-page reader with highlight.
// Data comes from Source.locator (scripts/build_evidence.py): rects_rel are 0-1 of the page,
// so highlight overlays stay aligned at any zoom. PDF sources show images; cantonal table
// sources (T01) show the workbook row excerpt and link to the underlying cantonal text.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PdfLocator, Source } from "../engine/types";

const DOC_SHORT: Record<string, string> = {
  D01: "Impfplan 2026",
  D02: "KLV-Referenz 2027",
  D03: "KLV Kommentar",
  D04: "pharmaSuisse",
  D05: "RSV Bulletin",
  D06: "Plan de vaccination 2026",
  D07: "Calendario vaccinale 2026",
  T01: "Kantonale Tabelle",
  L01: "Infovac",
  SMC_IBP: "Swissmedic Zulassungsliste",
};

export const isPdfSource = (s: Source): boolean => "pdf_page" in s.locator;
const pdfLoc = (s: Source): PdfLocator | null => ("pdf_page" in s.locator ? s.locator : null);

export function shortDocName(s: Source): string {
  return DOC_SHORT[s.doc_id] ?? s.document;
}

export function deepLink(s: Source): string | null {
  if (!s.url) return null;
  const loc = pdfLoc(s);
  return loc ? `${s.url}#page=${loc.pdf_page}` : s.url;
}

/** Chip label: "Impfplan 2026 · S. 22" or "Kantonale Tabelle · Rules 2". */
export function chipLabel(s: Source): string {
  const loc = s.locator;
  if ("pdf_page" in loc) return `${shortDocName(s)} · S. ${loc.pdf_page}`;
  if ("sheet" in loc) return `${shortDocName(s)} · ${loc.sheet} ${loc.row}`;
  return `${shortDocName(s)} · ${s.section}`;
}

// ---------------------------------------------------------------- chip + popover

export function SourceChip({ source, all = [source] }: { source: Source; all?: Source[] }) {
  const [open, setOpen] = useState(false);
  const [reader, setReader] = useState(false);
  return (
    <span style={{ position: "relative", display: "inline-block" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        title={source.quote}
        style={{
          border: "1px solid #b7c8e8", background: open ? "#dbe7fb" : "#eef4ff", color: "#1f4e9c",
          borderRadius: 12, padding: "1px 9px", fontSize: 12, cursor: "pointer", whiteSpace: "nowrap",
        }}
      >
        {isPdfSource(source) ? "📄" : "📊"} {chipLabel(source)}
      </button>
      {open && (
        <EvidencePopover
          source={source}
          onClose={() => setOpen(false)}
          onOpenReader={isPdfSource(source) ? () => { setOpen(false); setReader(true); } : undefined}
        />
      )}
      {reader && <EvidenceReader source={source} all={all} onClose={() => setReader(false)} />}
    </span>
  );
}

const popCard: React.CSSProperties = {
  position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 60, width: 400, maxWidth: "80vw",
  background: "#fff", border: "1px solid #d5dce8", borderRadius: 10, boxShadow: "0 10px 30px rgba(20,40,80,.22)",
  padding: 12, textAlign: "left",
};

function EvidencePopover({ source, onClose, onOpenReader }: { source: Source; onClose: () => void; onOpenReader?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const loc = pdfLoc(source);
  const link = deepLink(source);
  return (
    <div ref={ref} style={popCard}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <b style={{ fontSize: 13 }}>{shortDocName(source)}</b>
        <button onClick={onClose} style={{ border: "none", background: "none", cursor: "pointer", color: "#888" }}>✕</button>
      </div>
      <div style={{ color: "#667", fontSize: 12, marginBottom: 8 }}>
        {source.document} · {source.version} · {source.section}
        {loc ? ` · S. ${loc.pdf_page}` : "file" in source.locator ? ` · ${source.locator.sheet}, Zeile ${source.locator.row}` : ""}
      </div>
      {loc?.snippet_src ? (
        <img src={`/${loc.snippet_src}`} alt={`Ausschnitt: ${source.document}, S. ${loc.pdf_page}`}
          style={{ width: "100%", borderRadius: 6, border: "1px solid #e3e7ee", display: "block" }} />
      ) : (
        <div style={{ background: "#f6f8fb", border: "1px solid #e3e7ee", borderRadius: 6, padding: 8, fontSize: 13 }}>
          {source.quote}
          {source.underlying_source && (
            <div style={{ marginTop: 6, color: "#667", fontSize: 12 }}>Grundlage: {source.underlying_source}{source.underlying_date ? ` (${source.underlying_date})` : ""}</div>
          )}
        </div>
      )}
      <div style={{ fontSize: 12, color: "#445", fontStyle: "italic", margin: "8px 0" }}>„{source.quote}“</div>
      <div style={{ display: "flex", gap: 8 }}>
        {onOpenReader && (
          <button onClick={onOpenReader}
            style={{ background: "#1f4e9c", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px", fontSize: 13, cursor: "pointer" }}>
            Im Kontext lesen →
          </button>
        )}
        {link && (
          <a href={link} target="_blank" rel="noreferrer"
            style={{ border: "1px solid #b7c8e8", borderRadius: 6, padding: "6px 10px", fontSize: 13, color: "#1f4e9c", textDecoration: "none" }}>
            Original-PDF ↗
          </a>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- full-page reader

export function EvidenceReader({ source, all, onClose }: { source: Source; all: Source[]; onClose: () => void }) {
  const loc = pdfLoc(source);
  // Unique cited pages of the same document, in order, each with its list of citations.
  const pages = useMemo(() => {
    const byPage = new Map<number, Source[]>();
    for (const s of all) {
      const l = pdfLoc(s);
      if (!l || !l.page_src || s.doc_id !== source.doc_id) continue;
      byPage.set(l.pdf_page, [...(byPage.get(l.pdf_page) ?? []), s]);
    }
    return [...byPage.entries()].sort((a, b) => a[0] - b[0]);
  }, [all, source.doc_id]);

  const startIdx = Math.max(0, pages.findIndex(([p]) => loc && p === loc.pdf_page));
  const [idx, setIdx] = useState(startIdx);
  const [zoom, setZoom] = useState(1);
  const holder = useRef<HTMLDivElement>(null);
  const [page, citations] = pages[idx] ?? [loc?.pdf_page ?? 0, [source]];
  const onThisPage = pages.length === 0 ? [source] : citations;

  const scrollToHighlight = useCallback(() => {
    holder.current?.querySelector("[data-primary]")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);
  useEffect(() => { scrollToHighlight(); }, [idx, scrollToHighlight]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setIdx((i) => Math.min(pages.length - 1, i + 1));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, pages.length]);

  const img = onThisPage.map(pdfLoc).find((l) => l?.page_src)?.page_src;
  const link = deepLink(source);
  const backHere = pages.length > 0 ? pages.findIndex(([p]) => loc && p === loc.pdf_page) : -1;

  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(15,25,45,.55)", display: "flex", justifyContent: "center" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: "#fff", width: "min(1000px, 96vw)", margin: "3vh 0", borderRadius: 12, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid #e3e7ee", fontSize: 14 }}>
          <b>{shortDocName(source)}</b>
          <span style={{ color: "#667" }}>{source.document} · {source.version}</span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center" }}>
            {pages.length > 1 && (
              <>
                <button disabled={idx === 0} onClick={() => setIdx(idx - 1)} style={navBtn}>‹</button>
                <span style={{ fontSize: 13, color: "#445" }}>S. {page} ({idx + 1}/{pages.length})</span>
                <button disabled={idx === pages.length - 1} onClick={() => setIdx(idx + 1)} style={navBtn}>›</button>
              </>
            )}
            <button onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))} style={navBtn}>−</button>
            <span style={{ fontSize: 13, width: 42, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} style={navBtn}>+</button>
            {backHere >= 0 && idx !== backHere && (
              <button onClick={() => { setIdx(backHere); }} style={{ ...navBtn, color: "#1f4e9c", borderColor: "#b7c8e8" }}>Zum Zitat (S. {loc?.pdf_page})</button>
            )}
            {link && <a href={link} target="_blank" rel="noreferrer" style={{ ...navBtn, textDecoration: "none", color: "#1f4e9c" }}>Original ↗</a>}
            <button onClick={onClose} style={{ ...navBtn, fontWeight: 700 }}>✕</button>
          </span>
        </div>
        <div style={{ overflow: "auto", flex: 1, background: "#e9edf3", padding: 16 }}>
          <div ref={holder} style={{ position: "relative", width: `${zoom * 100}%`, minWidth: "100%", margin: "0 auto", background: "#fff", boxShadow: "0 4px 18px rgba(20,40,80,.25)" }}>
            {img && <img src={`/${img}`} alt={`${source.document}, Seite ${page}`} style={{ width: "100%", display: "block" }} draggable={false} />}
            {onThisPage.map((s) => {
              const l = pdfLoc(s);
              const primary = s.id === source.id;
              return (l?.rects_rel ?? []).map((r, i) => (
                <div key={`${s.id}-${i}`} data-primary={primary || undefined} title={primary ? s.quote : `${s.id}: ${s.quote}`}
                  style={{
                    position: "absolute", left: `${r[0] * 100}%`, top: `${r[1] * 100}%`,
                    width: `${(r[2] - r[0]) * 100}%`, height: `${(r[3] - r[1]) * 100}%`,
                    background: primary ? "rgba(255,213,0,.42)" : "rgba(80,140,255,.22)",
                    outline: primary ? "2px solid rgba(214,164,0,.95)" : "1px solid rgba(80,140,255,.6)",
                    borderRadius: 2, pointerEvents: "auto",
                  }} />
              ));
            })}
          </div>
        </div>
        <div style={{ padding: "8px 14px", borderTop: "1px solid #e3e7ee", fontSize: 12, color: "#667" }}>
          {onThisPage.length > 1 ? `${onThisPage.length} Zitate auf dieser Seite (gelb = aktuell)` : "Gelb markiert = das Zitat"}
          {pages.length > 1 ? ` · zitierte Seite ${idx + 1}/${pages.length} in ${shortDocName(source)}` : ""}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const navBtn: React.CSSProperties = {
  border: "1px solid #d5dce8", background: "#f6f8fb", borderRadius: 6, padding: "4px 10px",
  fontSize: 13, cursor: "pointer",
};
