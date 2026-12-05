type Position = { run: number; start: number; end: number };
type QuoteMatch = { first: Position; last: Position };

// This edition's embedded fonts return these codes for German letters in the
// extracted text. The PDF renders the correct glyphs.
const KLV_FONT_CHARS: Record<string, string> = {
  '¸': 'ü', '‰': 'ä', 'ˆ': 'ö', 'ƒ': 'Ä', '‹': 'Ü', '÷': 'Ö', '´': '«', 'ª': '»',
};

function indexText(runs: string[], typography: boolean, repairKlvFont = false) {
  const characters = runs.flatMap((text, run) => Array.from(
    text.matchAll(/\P{M}\p{M}*|\p{M}+/gu),
    (match) => {
      const original = match[0];
      return {
        value: (repairKlvFont ? KLV_FONT_CHARS[original] ?? original : original).normalize('NFKC'),
        run, start: match.index, end: match.index + original.length,
      };
    },
  )).filter(({ value }) => !/^[\s\u00ad\u200b]+$/u.test(value));
  const positions: Position[] = [];
  let compact = '';
  for (const [i, { value, ...position }] of characters.entries()) {
    const previous = characters[i - 1]?.value ?? '';
    const next = characters[i + 1]?.value ?? '';
    let letter = value;
    if (typography) {
      // Keep decimal separators and numeric ranges distinct from whole numbers.
      if (/^[.,/\p{Pd}]$/u.test(value) && /\d$/u.test(previous) && /^\d/u.test(next)) {
        letter = /\p{Pd}/u.test(value) ? '-' : value;
      } else {
        letter = value.replace(/[^\p{L}\p{M}\p{N}<>≤≥%+−=]/gu, '').toLowerCase();
      }
    }
    compact += letter;
    for (let j = 0; j < letter.length; j++) positions.push(position);
  }
  return { compact, positions };
}

function findAll(page: ReturnType<typeof indexText>, needle: string): QuoteMatch[] {
  if (!needle) return [];
  const matches: QuoteMatch[] = [];
  for (let i = page.compact.indexOf(needle); i >= 0; i = page.compact.indexOf(needle, i + needle.length)) {
    matches.push({ first: page.positions[i], last: page.positions[i + needle.length - 1] });
  }
  return matches;
}

export function indexPdfQuotes(runs: string[], repairKlvFont = false) {
  const literal = indexText(runs, false);
  let typographic: ReturnType<typeof indexText> | undefined;
  const tolerant = (quote: string) => {
    typographic ??= indexText(runs, true, repairKlvFont);
    return findAll(typographic, indexText([quote], true).compact);
  };

  return (quote: string): QuoteMatch[] => {
    const exact = findAll(literal, indexText([quote], false).compact);
    if (exact.length) return exact;

    const normalized = tolerant(quote);
    if (normalized.length === 1) return normalized;

    // Some coverage citations combine separate table cells. Highlight the
    // fragments only when every substantial clause is located uniquely.
    const clauses = quote.split(/:\s+|\s*\[…\]\s*/u);
    if (clauses.length < 2 || clauses.some((clause) => clause.trim().length < 20)) return [];
    const fragments = clauses.map(tolerant);
    return fragments.every((matches) => matches.length === 1) ? fragments.flat() : [];
  };
}
