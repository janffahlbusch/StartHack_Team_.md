// Client-side 1-page A4 PDF generator for the patient vaccination overview.
// Runs 100% locally in the browser (zero network requests, zero stored patient data).
// Uses measured adaptive density tiers so the document is always strictly 1 A4 page
// while maximizing font size and whitespace for older readers.
import { jsPDF } from "jspdf";
import type { CostKind, PatientOnePagerData, PatientVaccineCard, WhereKind } from "./model";

const PAGE_W = 210;
const MARGIN_X = 14;
const MARGIN_TOP = 11;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 182 mm
const FOOTER_TOP = 269; // footer + 10 mm bottom margin
const BODY_BOTTOM_LIMIT = FOOTER_TOP - 3;

type RGB = [number, number, number];

// Monochrome palette matching the counter frontend's light theme (frontend/src/index.css).
// Prints identically on colour and black-and-white pharmacy printers.
const COLORS = {
  ink: [0, 0, 0] as RGB,
  inkMuted: [100, 100, 100] as RGB,
  line: [210, 210, 210] as RGB,
  surface: [247, 247, 247] as RGB,
  hatch: [215, 215, 215] as RGB,
  white: [255, 255, 255] as RGB,
};

// "plain": outlined, the good case. "muted": grey surface, needs checking.
// "blocked": diagonal hatch, the frontend's monochrome way to say "not here / not covered".
type BoxStyle = "plain" | "muted" | "blocked";

interface TierSpec {
  name: "spacious" | "balanced" | "compact" | "tight";
  twoColCards: boolean;
  headerTitleSize: number;
  headerSubSize: number;
  reassureSize: number;
  sectionTitleSize: number;
  cardTitleSize: number;
  bodySize: number;
  metaSize: number;
  lineHeight: number;
  cardPadX: number;
  cardPadY: number;
  cardGap: number;
  sectionGap: number;
  includeSideEffects: boolean;
  notesLines: number;
}

const TIERS: TierSpec[] = [
  {
    name: "spacious",
    twoColCards: false,
    headerTitleSize: 16.5,
    headerSubSize: 9.8,
    reassureSize: 9.6,
    sectionTitleSize: 11.2,
    cardTitleSize: 11.5,
    bodySize: 9.8,
    metaSize: 8.8,
    lineHeight: 4.3,
    cardPadX: 4.0,
    cardPadY: 3.4,
    cardGap: 3.2,
    sectionGap: 4.8,
    includeSideEffects: true,
    notesLines: 3,
  },
  {
    name: "balanced",
    twoColCards: false,
    headerTitleSize: 15.5,
    headerSubSize: 9.2,
    reassureSize: 9.0,
    sectionTitleSize: 10.5,
    cardTitleSize: 10.6,
    bodySize: 9.1,
    metaSize: 8.4,
    lineHeight: 3.85,
    cardPadX: 3.5,
    cardPadY: 2.7,
    cardGap: 2.4,
    sectionGap: 3.8,
    includeSideEffects: true,
    notesLines: 2,
  },
  {
    name: "compact",
    twoColCards: false,
    headerTitleSize: 14.5,
    headerSubSize: 8.8,
    reassureSize: 8.5,
    sectionTitleSize: 9.8,
    cardTitleSize: 9.8,
    bodySize: 8.4,
    metaSize: 8.0,
    lineHeight: 3.45,
    cardPadX: 3.0,
    cardPadY: 2.0,
    cardGap: 1.5,
    sectionGap: 2.8,
    includeSideEffects: true,
    notesLines: 0,
  },
  {
    name: "tight",
    twoColCards: true,
    headerTitleSize: 14.0,
    headerSubSize: 8.5,
    reassureSize: 8.2,
    sectionTitleSize: 9.4,
    cardTitleSize: 9.2,
    bodySize: 8.0,
    metaSize: 7.7,
    lineHeight: 3.25,
    cardPadX: 2.6,
    cardPadY: 1.9,
    cardGap: 1.8,
    sectionGap: 2.5,
    includeSideEffects: false,
    notesLines: 0,
  },
];

// Built-in PDF Helvetica uses WinAnsiEncoding (supports DE/FR accents, umlauts, ß, œ, –, —, •, ·).
// Normalize any rare Unicode symbols outside WinAnsi so no garbled glyphs ever appear.
export function sanitizePdfText(input: string): string {
  return input
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/→/g, "->")
    .replace(/←/g, "<-")
    .replace(/✓|✔/g, "[ok]")
    .replace(/⚠/g, "!")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function setFill(doc: jsPDF, rgb: RGB): void {
  doc.setFillColor(rgb[0], rgb[1], rgb[2]);
}

function setDraw(doc: jsPDF, rgb: RGB): void {
  doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
}

function setText(doc: jsPDF, rgb: RGB): void {
  doc.setTextColor(rgb[0], rgb[1], rgb[2]);
}

function wrap(doc: jsPDF, text: string, maxW: number, fontSize: number, style: "normal" | "bold" = "normal"): string[] {
  doc.setFont("helvetica", style);
  doc.setFontSize(fontSize);
  return doc.splitTextToSize(sanitizePdfText(text), Math.max(10, maxW)) as string[];
}

function whereStyle(kind: WhereKind): BoxStyle {
  return kind === "pharmacy" ? "plain" : "blocked";
}

function costStyle(kind: CostKind): BoxStyle {
  switch (kind) {
    case "covered":
      return "plain";
    case "self_pay":
      return "blocked";
    case "prescription":
    case "check":
      return "muted";
  }
}

// 45° hatch lines clipped analytically to the rectangle (no PDF clipping paths needed).
function hatchRect(doc: jsPDF, x: number, y: number, w: number, h: number, step = 2.0): void {
  setDraw(doc, COLORS.hatch);
  doc.setLineWidth(0.3);
  for (let c = step; c < w + h; c += step) {
    // Line x' - x + (y' - y) = c, running from bottom-left to top-right.
    const x1 = x + Math.max(0, c - h);
    const y1 = y + Math.min(h, c);
    const x2 = x + Math.min(w, c);
    const y2 = y + Math.max(0, c - w);
    doc.line(x1, y1, x2, y2);
  }
}

function drawBox(doc: jsPDF, style: BoxStyle, x: number, y: number, w: number, h: number, r = 1.2): void {
  if (style === "plain") {
    setFill(doc, COLORS.white);
    setDraw(doc, COLORS.ink);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, w, h, r, r, "FD");
    return;
  }
  setFill(doc, COLORS.surface);
  doc.roundedRect(x, y, w, h, r, r, "F");
  if (style === "blocked") hatchRect(doc, x + 0.4, y + 0.4, w - 0.8, h - 0.8);
  setDraw(doc, style === "blocked" ? COLORS.ink : COLORS.line);
  doc.setLineWidth(style === "blocked" ? 0.35 : 0.3);
  doc.roundedRect(x, y, w, h, r, r, "S");
}

function sectionTitle(doc: jsPDF, text: string, y: number, size: number): void {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  setText(doc, COLORS.ink);
  doc.text(sanitizePdfText(text), MARGIN_X, y);
}

interface MeasuredCard {
  card: PatientVaccineCard;
  width: number;
  height: number;
  titleLines: string[];
  protectsLines: string[];
  whyLines: string[];
  whereLines: string[];
  costLines: string[];
  sideLines: string[];
  noteLines: string[];
  infoColW: number;
  sideBySideInfo: boolean;
}

function measureCard(
  doc: jsPDF,
  card: PatientVaccineCard,
  data: PatientOnePagerData,
  tier: TierSpec,
  cardW: number,
  forceFullWidth = false,
): MeasuredCard {
  const { copy } = data;
  const innerW = cardW - tier.cardPadX * 2;
  const badgeText = sanitizePdfText(card.statusBadge.toUpperCase());
  doc.setFont("helvetica", "bold");
  doc.setFontSize(Math.max(6.8, tier.metaSize - 1.0));
  const badgeReserve = doc.getTextWidth(badgeText) + 7.5;
  const titleLines = wrap(doc, card.title, innerW - badgeReserve, tier.cardTitleSize, "bold");
  const protectsLines = wrap(doc, `${copy.labelProtects}: ${card.protectsAgainst}`, innerW, tier.bodySize);
  const whyLines = wrap(doc, `${copy.labelWhy}: ${card.whyRecommended}`, innerW, tier.bodySize);

  const sideBySideInfo = forceFullWidth || !tier.twoColCards;
  const infoGap = 2.5;
  const infoColW = sideBySideInfo ? (innerW - infoGap) / 2 : innerW;
  const boxTextW = infoColW - 3.6;

  const whereLines = wrap(doc, `${copy.labelWhere}: ${card.whereToGet}`, boxTextW, tier.metaSize, "bold");
  const costBold = costStyle(card.costKind) === "blocked";
  const costLines = wrap(doc, `${copy.labelCost}: ${card.costText}`, boxTextW, tier.metaSize, costBold ? "bold" : "normal");

  const sideLines = tier.includeSideEffects
    ? wrap(doc, `${copy.labelSideEffects}: ${card.sideEffects}`, innerW, tier.metaSize)
    : [];
  const noteLines = card.importantNote
    ? wrap(doc, `${copy.labelNote}: ${card.importantNote}`, innerW, tier.metaSize, "bold")
    : [];

  const bodyH = (protectsLines.length + whyLines.length) * tier.lineHeight + 0.8;
  const infoLineH = tier.lineHeight - 0.35;
  const whereBoxH = whereLines.length * infoLineH + 2.2;
  const costBoxH = costLines.length * infoLineH + 2.2;
  const infoBlockH = sideBySideInfo ? Math.max(whereBoxH, costBoxH) + 1.4 : whereBoxH + costBoxH + 2.2;
  const sideH = sideLines.length ? sideLines.length * infoLineH + 1.0 : 0;
  const noteH = noteLines.length ? noteLines.length * infoLineH + 0.8 : 0;

  const height = bandHeight(titleLines.length, tier) + tier.cardPadY * 1.1 + bodyH + infoBlockH + sideH + noteH;

  return {
    card,
    width: cardW,
    height,
    titleLines,
    protectsLines,
    whyLines,
    whereLines,
    costLines,
    sideLines,
    noteLines,
    infoColW,
    sideBySideInfo,
  };
}

function bandHeight(titleLineCount: number, tier: TierSpec): number {
  return titleLineCount * (tier.lineHeight + 0.5) + tier.cardPadY * 1.1 + 0.6;
}

function drawCard(doc: jsPDF, m: MeasuredCard, x: number, y: number, tier: TierSpec): void {
  const r = 1.8;
  const bandH = bandHeight(m.titleLines.length, tier);

  // Outer card: white body, black outline
  setFill(doc, COLORS.white);
  setDraw(doc, COLORS.ink);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, m.width, m.height, r, r, "FD");

  // Inverted title band, like the "due" cards in the counter frontend
  setFill(doc, COLORS.ink);
  doc.roundedRect(x, y, m.width, bandH, r, r, "F");
  doc.rect(x, y + bandH - r, m.width, r, "F");

  const innerX = x + tier.cardPadX;
  let cy = y + tier.cardPadY * 0.75;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(tier.cardTitleSize);
  setText(doc, COLORS.white);
  const titleStep = tier.lineHeight + 0.5;
  for (let i = 0; i < m.titleLines.length; i++) {
    doc.text(m.titleLines[i], innerX, cy + 3.1 + i * titleStep);
  }

  // Status pill: solid white when a booster is due, outlined otherwise
  const badgeText = sanitizePdfText(m.card.statusBadge.toUpperCase());
  doc.setFont("helvetica", "bold");
  doc.setFontSize(Math.max(6.8, tier.metaSize - 1.0));
  const badgeW = doc.getTextWidth(badgeText) + 4.4;
  const badgeH = 4.5;
  const badgeX = x + m.width - tier.cardPadX - badgeW;
  const badgeY = y + (bandH - badgeH) / 2;
  const solid = m.card.status === "booster_due";
  setDraw(doc, COLORS.white);
  doc.setLineWidth(0.3);
  if (solid) {
    setFill(doc, COLORS.white);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2.25, 2.25, "FD");
  } else {
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2.25, 2.25, "S");
  }
  setText(doc, solid ? COLORS.ink : COLORS.white);
  doc.text(badgeText, badgeX + 2.2, badgeY + 3.1);

  cy = y + bandH + tier.cardPadY * 0.7;

  // Protects against + Why recommended
  doc.setFont("helvetica", "normal");
  doc.setFontSize(tier.bodySize);
  setText(doc, COLORS.ink);
  for (const line of m.protectsLines) {
    doc.text(line, innerX, cy + 2.7);
    cy += tier.lineHeight;
  }
  cy += 0.3;
  for (const line of m.whyLines) {
    doc.text(line, innerX, cy + 2.7);
    cy += tier.lineHeight;
  }
  cy += 0.9;

  // Where + Cost pills (2-up side-by-side or stacked in 2-col tight mode)
  const infoLineH = tier.lineHeight - 0.35;
  const whereBoxH = m.whereLines.length * infoLineH + 2.2;
  const costBoxH = m.costLines.length * infoLineH + 2.2;
  const rowH = m.sideBySideInfo ? Math.max(whereBoxH, costBoxH) : whereBoxH;

  drawBox(doc, whereStyle(m.card.whereKind), innerX, cy, m.infoColW, rowH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(tier.metaSize);
  setText(doc, COLORS.ink);
  for (let i = 0; i < m.whereLines.length; i++) {
    doc.text(m.whereLines[i], innerX + 1.8, cy + 3.2 + i * infoLineH);
  }

  const costX = m.sideBySideInfo ? innerX + m.infoColW + 2.5 : innerX;
  const costY = m.sideBySideInfo ? cy : cy + whereBoxH + 1.0;
  const costH = m.sideBySideInfo ? rowH : costBoxH;

  const cStyle = costStyle(m.card.costKind);
  drawBox(doc, cStyle, costX, costY, m.infoColW, costH);
  doc.setFont("helvetica", cStyle === "blocked" ? "bold" : "normal");
  doc.setFontSize(tier.metaSize);
  setText(doc, COLORS.ink);
  for (let i = 0; i < m.costLines.length; i++) {
    doc.text(m.costLines[i], costX + 1.8, costY + 3.2 + i * infoLineH);
  }

  cy = m.sideBySideInfo ? cy + rowH + 1.2 : costY + costH + 1.1;

  // Side effects
  if (m.sideLines.length) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(tier.metaSize);
    setText(doc, COLORS.inkMuted);
    for (const line of m.sideLines) {
      doc.text(line, innerX, cy + 2.5);
      cy += infoLineH;
    }
    cy += 0.6;
  }

  // Optional important note
  if (m.noteLines.length) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(tier.metaSize);
    setText(doc, COLORS.ink);
    for (const line of m.noteLines) {
      doc.text(line, innerX, cy + 2.5);
      cy += infoLineH;
    }
  }
}

function renderBody(doc: jsPDF, data: PatientOnePagerData, tier: TierSpec, draw: boolean): number {
  const { copy, meta } = data;
  let y = MARGIN_TOP;

  // 1. Header: black rule, title, subtitle
  if (draw) {
    setFill(doc, COLORS.ink);
    doc.rect(MARGIN_X, y, CONTENT_W, 1.6, "F");
  }
  y += 4.0;

  const titleLines = wrap(doc, copy.docTitle, CONTENT_W, tier.headerTitleSize, "bold");
  const subLines = wrap(doc, copy.docSubtitle, CONTENT_W, tier.headerSubSize);
  if (draw) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(tier.headerTitleSize);
    setText(doc, COLORS.ink);
    for (let i = 0; i < titleLines.length; i++) {
      doc.text(titleLines[i], MARGIN_X, y + 4.4 + i * 5.8);
    }
  }
  y += titleLines.length * 5.8 + 0.8;

  if (draw) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(tier.headerSubSize);
    setText(doc, COLORS.inkMuted);
    for (let i = 0; i < subLines.length; i++) {
      doc.text(subLines[i], MARGIN_X, y + 3.0 + i * 3.9);
    }
  }
  y += subLines.length * 3.9 + 1.8;

  // Metadata row between hairlines
  const metaParts = [
    `${copy.metaDate}: ${meta.evaluatedOnFormatted}`,
    `${copy.metaCanton}: ${meta.canton} (${meta.cantonName})`,
  ];
  if (meta.age !== null) metaParts.push(copy.metaAge(meta.age));
  const metaLine = metaParts.join("   |   ");
  const metaH = 6.6;
  if (draw) {
    setDraw(doc, COLORS.line);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, y, MARGIN_X + CONTENT_W, y);
    doc.line(MARGIN_X, y + metaH, MARGIN_X + CONTENT_W, y + metaH);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(tier.metaSize);
    setText(doc, COLORS.ink);
    doc.text(sanitizePdfText(metaLine), MARGIN_X, y + 4.4);
  }
  y += metaH + 2.4;

  // Reassurance line
  const reassureLines = wrap(doc, copy.reassuranceLine, CONTENT_W - 6, tier.reassureSize);
  const reassureH = reassureLines.length * (tier.lineHeight - 0.3) + 2.8;
  if (draw) {
    setFill(doc, COLORS.surface);
    doc.roundedRect(MARGIN_X, y, CONTENT_W, reassureH, 1.2, 1.2, "F");
    setFill(doc, COLORS.ink);
    doc.rect(MARGIN_X, y, 1.2, reassureH, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(tier.reassureSize);
    setText(doc, COLORS.ink);
    for (let i = 0; i < reassureLines.length; i++) {
      doc.text(reassureLines[i], MARGIN_X + 3.5, y + 3.6 + i * (tier.lineHeight - 0.3));
    }
  }
  y += reassureH + tier.sectionGap;

  // 2. Recommended vaccinations
  if (draw) sectionTitle(doc, copy.sectionRecommended, y + 3.4, tier.sectionTitleSize);
  y += 5.0;

  if (data.recommended.length === 0) {
    const emptyLines = wrap(doc, copy.sectionNoneDueBody, CONTENT_W - 8, tier.bodySize);
    const boxH = 8 + emptyLines.length * tier.lineHeight + 3;
    if (draw) {
      drawBox(doc, "plain", MARGIN_X, y, CONTENT_W, boxH, 1.8);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(tier.cardTitleSize);
      setText(doc, COLORS.ink);
      doc.text(sanitizePdfText(copy.sectionNoneDueTitle), MARGIN_X + 4, y + 5.6);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(tier.bodySize);
      for (let i = 0; i < emptyLines.length; i++) {
        doc.text(emptyLines[i], MARGIN_X + 4, y + 10.2 + i * tier.lineHeight);
      }
    }
    y += boxH + tier.sectionGap;
  } else if (!tier.twoColCards) {
    for (let i = 0; i < data.recommended.length; i++) {
      const m = measureCard(doc, data.recommended[i], data, tier, CONTENT_W);
      if (draw) drawCard(doc, m, MARGIN_X, y, tier);
      y += m.height + (i < data.recommended.length - 1 ? tier.cardGap : tier.sectionGap);
    }
  } else {
    const colGap = 3.0;
    const colW = (CONTENT_W - colGap) / 2;
    for (let i = 0; i < data.recommended.length; i += 2) {
      const hasRight = i + 1 < data.recommended.length;
      if (!hasRight) {
        const full = measureCard(doc, data.recommended[i], data, tier, CONTENT_W, true);
        if (draw) drawCard(doc, full, MARGIN_X, y, tier);
        y += full.height + tier.sectionGap;
      } else {
        const left = measureCard(doc, data.recommended[i], data, tier, colW);
        const right = measureCard(doc, data.recommended[i + 1], data, tier, colW);
        const rowH = Math.max(left.height, right.height);
        if (draw) {
          drawCard(doc, { ...left, height: rowH }, MARGIN_X, y, tier);
          drawCard(doc, { ...right, height: rowH }, MARGIN_X + colW + colGap, y, tier);
        }
        y += rowH + (i + 2 < data.recommended.length ? tier.cardGap : tier.sectionGap);
      }
    }
  }

  // 3. Same-visit callout (when >= 2 recommended)
  if (data.sameVisitNote) {
    const svLines = wrap(doc, `${copy.sectionSameVisit} ${data.sameVisitNote.text}`, CONTENT_W - 6, tier.metaSize, "bold");
    const svLineH = tier.lineHeight - 0.35;
    const svH = svLines.length * svLineH + 3.0;
    if (draw) {
      drawBox(doc, data.sameVisitNote.kind === "allowed" ? "muted" : "blocked", MARGIN_X, y, CONTENT_W, svH, 1.3);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(tier.metaSize);
      setText(doc, COLORS.ink);
      for (let i = 0; i < svLines.length; i++) {
        doc.text(svLines[i], MARGIN_X + 3, y + 3.4 + i * svLineH);
      }
    }
    y += svH + tier.sectionGap;
  }

  // 4. Upcoming doses to remember (e.g. 2nd dose of Shingles, next booster)
  if (data.upcoming.length > 0) {
    if (draw) sectionTitle(doc, copy.sectionUpcoming, y + 3.1, tier.sectionTitleSize - 0.5);
    y += 4.5;
    const rowLineH = tier.lineHeight - 0.4;
    const itemLines = data.upcoming.map((u) =>
      wrap(doc, `• ${u.name} (${copy.badgeNextDose(u.dateFormatted)}): ${u.summary}`, CONTENT_W - 6, tier.metaSize),
    );
    const boxH = itemLines.reduce((acc, lines) => acc + lines.length * rowLineH + 0.6, 2.6);
    if (draw) {
      drawBox(doc, "muted", MARGIN_X, y, CONTENT_W, boxH, 1.3);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(tier.metaSize);
      setText(doc, COLORS.ink);
      let cy = y + 3.3;
      for (const lines of itemLines) {
        for (const line of lines) {
          doc.text(line, MARGIN_X + 3, cy);
          cy += rowLineH;
        }
        cy += 0.6;
      }
    }
    y += boxH + tier.sectionGap;
  }

  // 5. Other checked vaccinations, one per row so nothing wraps at half width
  if (data.other.length > 0) {
    if (draw) sectionTitle(doc, copy.sectionOther, y + 3.1, tier.sectionTitleSize - 0.5);
    y += 4.4;

    const lineH = tier.lineHeight - 0.45;
    const rows = data.other.map((o) => ({
      lines: wrap(doc, `${o.name} [${o.badge}] — ${o.summary}`, CONTENT_W - 6, tier.metaSize - 0.3),
      clarify: o.kind === "clarify",
    }));
    const listH = rows.reduce((s, r) => s + r.lines.length * lineH + 0.6, 2.4);
    if (draw) {
      drawBox(doc, "muted", MARGIN_X, y, CONTENT_W, listH, 1.3);
      let cy = y + 3.2;
      doc.setFontSize(tier.metaSize - 0.3);
      for (const r of rows) {
        doc.setFont("helvetica", r.clarify ? "bold" : "normal");
        setText(doc, r.clarify ? COLORS.ink : COLORS.inkMuted);
        for (const line of r.lines) {
          doc.text(line, MARGIN_X + 3, cy);
          cy += lineH;
        }
        cy += 0.6;
      }
    }
    y += listH + tier.sectionGap;
  }

  // 6. Next steps (reassuring take-home guidance)
  if (draw) sectionTitle(doc, copy.sectionNextSteps, y + 3.1, tier.sectionTitleSize - 0.5);
  y += 4.5;

  const stepLineH = tier.lineHeight - 0.35;
  const wrappedSteps = copy.nextSteps.map((s, idx) => wrap(doc, `${idx + 1}. ${s}`, CONTENT_W - 6, tier.metaSize));
  const stepsH = wrappedSteps.reduce((acc, ls) => acc + ls.length * stepLineH + 0.7, 2.5);
  if (draw) {
    drawBox(doc, "muted", MARGIN_X, y, CONTENT_W, stepsH, 1.3);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(tier.metaSize);
    setText(doc, COLORS.ink);
    let cy = y + 3.4;
    for (const ls of wrappedSteps) {
      for (const line of ls) {
        doc.text(line, MARGIN_X + 3, cy);
        cy += stepLineH;
      }
      cy += 0.7;
    }
  }
  y += stepsH + tier.sectionGap;

  // 7. Ruled notes box for older patients to jot down questions at home (shown whenever space fits cleanly)
  const notesLines = tier.notesLines > 0 ? tier.notesLines : 2;
  {
    const hintLines = wrap(doc, copy.sectionNotesHint, CONTENT_W - 6, tier.metaSize - 0.2);
    const notesH = 6.2 + hintLines.length * (tier.lineHeight - 0.4) + notesLines * 6.5 + 2.5;
    if (y + notesH <= BODY_BOTTOM_LIMIT) {
      if (draw) {
        drawBox(doc, "plain", MARGIN_X, y, CONTENT_W, notesH, 1.5);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(tier.metaSize + 0.4);
        setText(doc, COLORS.ink);
        doc.text(sanitizePdfText(copy.sectionNotesTitle), MARGIN_X + 3.5, y + 4.4);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(tier.metaSize - 0.2);
        setText(doc, COLORS.inkMuted);
        let cy = y + 8.0;
        for (const line of hintLines) {
          doc.text(line, MARGIN_X + 3.5, cy);
          cy += tier.lineHeight - 0.4;
        }
        setDraw(doc, COLORS.line);
        doc.setLineWidth(0.3);
        for (let l = 0; l < notesLines; l++) {
          const ly = cy + 4.5 + l * 6.5;
          doc.line(MARGIN_X + 3.5, ly, MARGIN_X + CONTENT_W - 3.5, ly);
        }
      }
      y += notesH;
    }
  }

  return y;
}

function drawFooter(doc: jsPDF, data: PatientOnePagerData): void {
  const { copy, meta } = data;
  let y = FOOTER_TOP;
  const size = 7.6;
  const step = 3.2;

  setDraw(doc, COLORS.ink);
  doc.setLineWidth(0.35);
  doc.line(MARGIN_X, y, MARGIN_X + CONTENT_W, y);
  y += 3.6;

  const srcText = `${copy.footerSourcesLabel}: ${copy.footerSourcesValue(meta.canton, meta.rulesVersion)}`;
  const srcLines = wrap(doc, srcText, CONTENT_W, size, "bold");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  setText(doc, COLORS.ink);
  for (let i = 0; i < Math.min(2, srcLines.length); i++) {
    doc.text(srcLines[i], MARGIN_X, y);
    y += step;
  }

  const infoLines = wrap(doc, `${copy.footerMoreInfo}   ·   ${copy.footerPrivacy}`, CONTENT_W, size);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(size);
  for (let i = 0; i < Math.min(2, infoLines.length); i++) {
    doc.text(infoLines[i], MARGIN_X, y);
    y += step;
  }

  const discLines = wrap(doc, copy.footerDisclaimer, CONTENT_W, size);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(size);
  setText(doc, COLORS.inkMuted);
  for (let i = 0; i < Math.min(2, discLines.length); i++) {
    doc.text(discLines[i], MARGIN_X, y + i * step);
  }
}

export interface GeneratedPdf {
  doc: jsPDF;
  tier: TierSpec["name"];
  fileName: string;
  pageCount: number;
  toBlob(): Blob;
  toArrayBuffer(): ArrayBuffer;
  download(): void;
}

/**
 * Generates a strict 1-page A4 patient vaccination overview PDF completely client-side.
 * Selects the most spacious readable tier that fits above the pinned official footer.
 */
export function generatePatientOnePagerPdf(data: PatientOnePagerData): GeneratedPdf {
  const probe = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  let chosen = TIERS[TIERS.length - 1];
  for (const tier of TIERS) {
    const endY = renderBody(probe, data, tier, false);
    if (endY <= BODY_BOTTOM_LIMIT) {
      chosen = tier;
      break;
    }
  }

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  doc.setProperties({
    title: sanitizePdfText(data.copy.docTitle),
    subject: sanitizePdfText(data.copy.docSubtitle),
    creator: "Vaccine Navigator",
  });

  renderBody(doc, data, chosen, true);
  drawFooter(doc, data);

  return {
    doc,
    tier: chosen.name,
    fileName: data.fileName,
    pageCount: doc.getNumberOfPages(),
    toBlob: () => doc.output("blob"),
    toArrayBuffer: () => doc.output("arraybuffer"),
    download: () => doc.save(data.fileName),
  };
}
