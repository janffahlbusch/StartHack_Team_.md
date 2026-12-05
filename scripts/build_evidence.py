"""Add exact quote positions to rules/sources.json and render citation evidence images.

For every source with locator.pdf_page, locate the quote on the page with PyMuPDF:
store the bounding boxes (PDF points and normalized 0-1 coordinates) in the locator and
render two WebP images into public/evidence/:
  - snippets/<ID>.webp   the quoted paragraph, zoomed, with the exact lines highlighted
  - pages/<DOC>_pNNN.webp  the full cited page (reading resolution, shared across sources)

Matching is a normalized word stream (NFKC, alnum only, ss for ß), so it tolerates
hyphenation, ligatures, dashes and quote styles. The script FAILS if a quote is not
found at its declared position: a wrong position is worse than no position.

Usage: python3 -I scripts/build_evidence.py   (after scripts/build_sources.py)
Needs pymupdf and pillow. Only reads GSK_Data_Pack/01_Official_documents; booklet
images are never touched (fictional patient data, never published).
"""
import io
import json
import os
import sys
import unicodedata
from pathlib import Path

import pymupdf
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "rules" / "sources.json"
OUT = ROOT / "public" / "evidence"
SNIPPET_DPI = 160
PAGE_DPI = 140
MARGIN_PT = 14


def find_pack() -> Path:
    for p in (os.environ.get("GSK_DATA_PACK"), ROOT / "GSK_Data_Pack", Path.home() / "GSK_Data_Pack"):
        if p and Path(p, "01_Official_documents").is_dir():
            return Path(p)
    sys.exit("GSK_Data_Pack not found (set GSK_DATA_PACK)")


DOCS = find_pack() / "01_Official_documents"


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", s).replace("ß", "ss")
    return "".join(c for c in s if c.isalnum())


def call(obj, name, *args, **kw):
    """PyMuPDF 1.x/2.x naming tolerance."""
    fn = getattr(obj, name, None) or getattr(obj, _camel(name))
    return fn(*args, **kw)


def _camel(snake: str) -> str:
    head, *rest = snake.split("_")
    return head + "".join(p.title() for p in rest)


def _segments(stream: str, needle: str):
    """Greedy: longest occurring prefix of the rest, repeat. Tolerates table-column
    interleaving and a few discrepancy characters. Returns [(pos, len)]."""
    segs, rest = [], needle
    while rest:
        lo, hi, best_len, best_pos = 1, len(rest), 0, -1
        while lo <= hi:
            mid = (lo + hi) // 2
            p = stream.find(rest[:mid])
            if p >= 0:
                best_len, best_pos = mid, p
                lo = mid + 1
            else:
                hi = mid - 1
        if best_len == 0:
            rest = rest[1:]  # drop a discrepancy character
            continue
        segs.append((best_pos, best_len))
        rest = rest[best_len:]
    return segs


def _line_rects(words, wi_set):
    lines = {}
    for wi in sorted(wi_set):
        w = words[wi]
        key = (w[5], w[6])  # block, line
        r = pymupdf.Rect(w[:4])
        lines[key] = lines[key] | r if key in lines else r
    rects = list(lines.values())
    rects.sort(key=lambda r: (int(r.y0), r.x0))
    return rects


def locate(page, quote: str):
    """Return (rects, count, mode): rects per line, number of occurrences, 'exact' or
    'segmented'. (None, 0, None) when not found. Segmented matching covers quotes cut
    across table columns by the extractor; >=90% of the quote must be covered."""
    words = call(page, "get_text", "words")
    stream_parts, index = [], []
    for wi, w in enumerate(words):
        t = norm(w[4])
        stream_parts.append(t)
        index.extend([wi] * len(t))
    stream = "".join(stream_parts)
    needle = norm(quote)
    if not needle:
        return None, 0, None
    pos = stream.find(needle)
    count = stream.count(needle)
    if count:
        return _line_rects(words, set(index[pos:pos + len(needle)])), count, "exact"
    segs = _segments(stream, needle)
    covered = sum(n for _, n in segs)
    if not segs or covered < 0.9 * len(needle):
        return None, 0, None
    wi_set = set()
    for p, n in segs:
        wi_set.update(index[p:p + n])
    return _line_rects(words, wi_set), 1, "segmented"


def rel(rect, page_rect):
    w, h = page_rect.width, page_rect.height
    return [round(rect.x0 / w, 5), round(rect.y0 / h, 5), round(rect.x1 / w, 5), round(rect.y1 / h, 5)]


def save_webp(pix, path: Path, quality: int):
    img = Image.open(io.BytesIO(pix.tobytes("png")))
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "WEBP", quality=quality)


def main() -> int:
    sources = json.loads(SOURCES.read_text(encoding="utf-8"))
    docs = {}
    missing, multi = [], []

    # Phase 1: locate every quote first. A single miss aborts BEFORE anything is written,
    # so images and sources.json can never go out of sync on a partial failure.
    located = []
    for s in sources:
        loc = s["locator"]
        if "pdf_page" not in loc:
            continue  # table sources (T01): the UI renders the row excerpt instead
        doc_id, pno = s["doc_id"], loc["pdf_page"]
        if doc_id not in docs:
            docs[doc_id] = pymupdf.open(DOCS / s["file"])
        page = docs[doc_id][pno - 1]  # locators are 1-based
        rects, count, mode = locate(page, s["quote"])
        if rects is None:
            missing.append(f"{s['id']}: quote not found on {doc_id} p.{pno}")
            continue
        if count > 1:
            multi.append(f"{s['id']}: {count} matches on {doc_id} p.{pno} (first used)")
        if mode == "segmented":
            multi.append(f"{s['id']}: segmented match on {doc_id} p.{pno} (table layout)")
        located.append((s, page, rects))

    if missing:
        print("\n".join(missing), file=sys.stderr)
        print(f"{len(missing)} quote(s) could not be located: nothing was written", file=sys.stderr)
        return 1

    # Phase 2: annotate the locators and render the images.
    pages_done, rendered = set(), 0
    for s, page, rects in located:
        loc = s["locator"]
        doc_id, pno = s["doc_id"], loc["pdf_page"]
        bbox = rects[0]
        for r in rects[1:]:
            bbox |= r

        snippet_rel = f"evidence/snippets/{s['id']}.webp"
        page_rel = f"evidence/pages/{doc_id}_p{pno:03d}.webp"
        ph = page.rect.height
        loc.update({
            # Native PDF space (bottom-left) for pdf.js overlays (frontend PdfPreview),
            # plus top-left points and 0-1 relative coordinates for the image UI.
            "rects": [[round(r.x0, 1), round(ph - r.y1, 1), round(r.x1, 1), round(ph - r.y0, 1)] for r in rects],
            "page_size_pt": [round(page.rect.width, 1), round(page.rect.height, 1)],
            "bbox_pt": [round(v, 1) for v in bbox],
            "rects_pt": [[round(v, 1) for v in r] for r in rects],
            "bbox_rel": rel(bbox, page.rect),
            "rects_rel": [rel(r, page.rect) for r in rects],
            "snippet_src": snippet_rel,
            "page_src": page_rel,
        })

        clip = (bbox + (-MARGIN_PT, -MARGIN_PT, MARGIN_PT, MARGIN_PT)) & page.rect
        annot = call(page, "add_highlight_annot", quads=rects)
        save_webp(call(page, "get_pixmap", clip=clip, dpi=SNIPPET_DPI), OUT.parent / snippet_rel, 82)
        call(page, "delete_annot", annot)
        rendered += 1

        if (doc_id, pno) not in pages_done:
            save_webp(call(page, "get_pixmap", dpi=PAGE_DPI), OUT.parent / page_rel, 78)
            pages_done.add((doc_id, pno))

    SOURCES.write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for m in multi:
        print(f"warning: {m}")
    total = sum(f.stat().st_size for f in OUT.rglob("*.webp"))
    print(f"located {rendered} quotes, rendered {rendered} snippets and {len(pages_done)} pages "
          f"({total / 1e6:.1f} MB) into {OUT.relative_to(ROOT)}; updated {SOURCES.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
