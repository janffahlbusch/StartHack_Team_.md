import type { ReaderIssueCode, VaccineKey } from "../engine/types";

export interface VaccineClassification {
  vaccine: VaccineKey;
  matched: boolean;
  fuzzy?: boolean;
  unclearReason: string | null;
  unclearCode: ReaderIssueCode | null;
}

const VACCINE_RULES: ReadonlyArray<{ vaccine: VaccineKey; patterns: RegExp[] }> = [
  {
    vaccine: "dtpa_ipv",
    patterns: [
      /\binfanrix(?:tm|m|[™®])?\s*hex[ae]\b/i,
      /\binfanrix(?:tm|m|[™®])?\s*d?tpa[- ]?[ie1dl]p[vy]\b/i,
      /\binfanrix[- ]?ipv\b/i,
      /\bb[co0]?o?str[i1l]?x[- ]?po(?:l[i1l][co0]|ti[o0])\b/i,
      /\brepevax\b/i,
      /\btetraxim\b/i,
      /\bpentaxim\b/i,
      /\bhexaxim\b/i,
      /\bvaxelis\b/i,
      /[db]i?te\s*pe[rn].*po[lt]io/i,
      /\b[db8s]tp[ae]?[- +/]*(?:(?:h|li)ep[ab][- +/]*)?(?:po[lt]i[o0]|[ie1dl]p[vy])\b/i,
      /\b[db8s]tp[ae]?[- +/]+[ie1dl]p\b/i,
      /\bdtpa[- +/]*ipv\b/i,
    ],
  },
  {
    vaccine: "dtpa",
    patterns: [
      // Never treat Boostrix + polio/polo OCR text as pertussis without polio.
      // Optional leading I/l/|/1 allows the blue vertical stripe on Boostrix® stickers ("IBoostrix*").
      /(?:^|[\s([,/])[iIl|1]?bo[o0]str[i1l]?x(?=$|[^a-z])(?!.*po(?:l[i1l]?[ico0]|ti[o0]))/i,
      /\badacel\b/i,
      /\bdtpa\b/i,
      /\btdap\b/i,
    ],
  },
  {
    vaccine: "dt_ipv",
    patterns: [/\brevaxis\b/i, /\bdt[- +/]*ipv\b/i, /\btd[- +/]*ipv\b/i, /\b[db]i?te\s*po[lt]io\b/i],
  },
  {
    vaccine: "dt",
    patterns: [
      /\bt[da][- ]?pur\b|\btdpur\b/i,
      /\bdt[- ]?vax\b/i,
      /dipht[eéh]r.*t[eé]tan/i,
      /(?:^|[\s,(/+])(?:dt|td)(?:$|[\s,.)/+])/i,
    ],
  },
  {
    vaccine: "tetanus",
    patterns: [/\btetanol\b/i, /\btetavax\b/i, /\bt[eé]tanos\b/i, /\btetano\b/i, /\btetanus\b/i],
  },
  {
    vaccine: "tbe",
    patterns: [/\bfsme\b/i, /\bmeve\b/i, /\bencep?ur\b/i, /\btbe\b/i, /enc[eé]phalite.*[aà]\s*tiques/i],
  },
  {
    vaccine: "influenza",
    patterns: [
      /\befluelda\b/i,
      /\bvaxigrip\b/i,
      /\bfluarix\b/i,
      /\binfluvac\b/i,
      /\bflucelvax\b/i,
      /\bfluad\b/i,
      /\bgrippe\b/i,
      /\binfluenza\b/i,
    ],
  },
  {
    vaccine: "covid_19",
    patterns: [
      /\bcomi(?:rn|rm|m)aty/i,
      /\bspikevax\b/i,
      /\bnuvaxovid\b/i,
      /\bvaxzevria\b/i,
      /\bcovid\b/i,
      /sars[- ]?cov/i,
      /\bbiontech\b/i,
      /\bmoderna\b/i,
      /\blp\.8\.1\b/i,
      /\bkp\.?2\b/i,
      /\bjn\.?1\b/i,
      /\bxbb\b/i,
    ],
  },
  {
    vaccine: "herpes_zoster",
    patterns: [/\bshingrix\b/i, /herp[eè]s\s*zoster/i, /\bzona\b/i, /g[üu]rtelrose/i],
  },
  {
    vaccine: "herpes_zoster_live",
    patterns: [/\bzostavax\b/i],
  },
  {
    vaccine: "pneumo_ppv23",
    patterns: [/\bpneumovax\b/i, /\bppv\s*23\b/i, /23[- ]?valent/i],
  },
  {
    vaccine: "pneumo_pcv21",
    patterns: [/\bcapvaxive\b/i, /\bpcv\s*21\b/i],
  },
  {
    vaccine: "pneumo_pcv20",
    patterns: [/\bprevenar\s*20(?=\b|[^0-9])/i, /\bapexxnar\b/i, /\bpcv\s*20(?=\b|[^0-9])/i],
  },
  {
    vaccine: "pneumo_pcv15",
    patterns: [/\bvaxneuvance\b/i, /\bpcv\s*15(?=\b|[^0-9])/i],
  },
  {
    vaccine: "pneumo_pcv13",
    patterns: [/\bprev(?:e)?nar\s*13(?=\b|[^0-9])/i, /\bpcv\s*13(?=\b|[^0-9])/i],
  },
  {
    vaccine: "men_acwy",
    patterns: [
      /\bmen\s*veo\b/i,
      /\bnimenrix\b/i,
      /\bmenquadfi\b/i,
      /\bmencevax\b/i,
      /\bacwy\b/i,
      /\bmen\s*a[, /.]*c[, /.]*w[, /.]*y\b/i,
      /m[eé]ningocoques?\s*acwy/i,
    ],
  },
  {
    vaccine: "men_b",
    patterns: [/\bbexsero\b/i, /\btrumenba\b/i, /\b4cmenb\b/i, /m[eé]ningocoques?\s*b\b/i, /meningokokken\s*b\b/i],
  },
  {
    vaccine: "rsv",
    patterns: [/\barexvy\b/i, /\babrysvo\b/i, /\bmresvia\b/i, /\brsv\b/i],
  },
  {
    vaccine: "other",
    patterns: [
      /\bm\s*m\s*r\s*v?\b/i,
      /\bpriorix\b/i,
      /\bproquad\b/i,
      /m-m-rvaxpro/i,
      /\brorv?\b/i,
      /\bmasern\b/i,
      /\brougeole\b/i,
      /\bmenjugate\b/i,
      /\bmen\s*c\b/i,
      /\bengerix\b/i,
      /\btwin[rv]ix\b/i,
      /\b720\s*\/\s*20\b/,
      /\bhavrix\b/i,
      /\bepaxal\b/i,
      /\bgardasil\b/i,
      /\bcervarix\b/i,
      /\bhpv\b/i,
      /\bhepatitis\b/i,
      /\bh[eé]patite\b/i,
      /\bvarilrix\b/i,
      /\bvarivax\b/i,
      /\bstamaril\b/i,
      /\btyphim\b/i,
      /\bvivaxim\b/i,
      /\brabipur\b/i,
      /\bixiaro\b/i,
      /\bdukoral\b/i,
    ],
  },
];

// Closed lexicon of unambiguous Swissmedic brand names (length >= 6).
// Excludes short/confusable codes (dT, Td, dTpa, PCV*) and shared brand stems (Boostrix, Infanrix, Prevenar).
const SWISS_BRAND_LEXICON: ReadonlyArray<{ brand: string; vaccine: VaccineKey }> = [
  { brand: "spikevax", vaccine: "covid_19" },
  { brand: "comirnaty", vaccine: "covid_19" },
  { brand: "nuvaxovid", vaccine: "covid_19" },
  { brand: "vaxzevria", vaccine: "covid_19" },
  { brand: "shingrix", vaccine: "herpes_zoster" },
  { brand: "zostavax", vaccine: "herpes_zoster_live" },
  { brand: "bexsero", vaccine: "men_b" },
  { brand: "trumenba", vaccine: "men_b" },
  { brand: "revaxis", vaccine: "dt_ipv" },
  { brand: "repevax", vaccine: "dtpa_ipv" },
  { brand: "tetraxim", vaccine: "dtpa_ipv" },
  { brand: "pentaxim", vaccine: "dtpa_ipv" },
  { brand: "hexaxim", vaccine: "dtpa_ipv" },
  { brand: "vaxelis", vaccine: "dtpa_ipv" },
  { brand: "adacel", vaccine: "dtpa" },
  { brand: "encepur", vaccine: "tbe" },
  { brand: "fsmeimmun", vaccine: "tbe" },
  { brand: "mencevax", vaccine: "men_acwy" },
  { brand: "nimenrix", vaccine: "men_acwy" },
  { brand: "menquadfi", vaccine: "men_acwy" },
  { brand: "menveo", vaccine: "men_acwy" },
  { brand: "vaxigrip", vaccine: "influenza" },
  { brand: "efluelda", vaccine: "influenza" },
  { brand: "fluarix", vaccine: "influenza" },
  { brand: "influvac", vaccine: "influenza" },
  { brand: "flucelvax", vaccine: "influenza" },
  { brand: "pneumovax", vaccine: "pneumo_ppv23" },
  { brand: "vaxneuvance", vaccine: "pneumo_pcv15" },
  { brand: "capvaxive", vaccine: "pneumo_pcv21" },
  { brand: "apexxnar", vaccine: "pneumo_pcv20" },
  { brand: "arexvy", vaccine: "rsv" },
  { brand: "abrysvo", vaccine: "rsv" },
  { brand: "mresvia", vaccine: "rsv" },
  { brand: "twinrix", vaccine: "other" },
  { brand: "engerix", vaccine: "other" },
  { brand: "priorix", vaccine: "other" },
  { brand: "proquad", vaccine: "other" },
  { brand: "menjugate", vaccine: "other" },
  { brand: "gardasil", vaccine: "other" },
  { brand: "cervarix", vaccine: "other" },
  { brand: "havrix", vaccine: "other" },
  { brand: "varilrix", vaccine: "other" },
  { brand: "varivax", vaccine: "other" },
  { brand: "stamaril", vaccine: "other" },
  { brand: "rabipur", vaccine: "other" },
  { brand: "dukoral", vaccine: "other" },
  { brand: "tetanol", vaccine: "tetanus" },
  { brand: "tetavax", vaccine: "tetanus" },
];

const LEXICON_NOISE_WORDS = new Set([
  "erwachsene",
  "adultes",
  "kinder",
  "enfants",
  "auffrischung",
  "rappel",
  "booster",
  "strasse",
]);

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function foldAscii(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const POLIO_OCR_RE = /\bpo(?:li[o0a]|ti[o0]|ll?[o0])\b/i;
const PERTUSSIS_OCR_RE = /\bpe[rn]t?\b/i;

function matchHistoricalDtpPolioFuzzy(trimmed: string): VaccineKey | null {
  const polioMatch = trimmed.match(POLIO_OCR_RE);
  if (!polioMatch || polioMatch.index === undefined) {
    return null;
  }

  const beforePolio = trimmed.slice(0, polioMatch.index).trim();
  if (!beforePolio) {
    return null;
  }

  const pertMatch = beforePolio.match(PERTUSSIS_OCR_RE);
  if (pertMatch && pertMatch.index !== undefined) {
    const prefixLetters = foldAscii(beforePolio.slice(0, pertMatch.index)).replace(/[^a-z]/g, "");
    if (
      prefixLetters.startsWith("d") &&
      prefixLetters.length >= 2 &&
      prefixLetters.length <= 5 &&
      levenshtein(prefixLetters, "dite") <= 2
    ) {
      return "dtpa_ipv";
    }
    return null;
  }

  // Without a pertussis token, keep middle words restricted so unknown products + polio don't map to dt_ipv.
  const words = beforePolio.split(/\s+/).filter(Boolean);
  if (words.some((w, idx) => idx > 0 && w.replace(/[^a-z]/gi, "").length >= 3)) {
    return null;
  }

  const prefixLetters = foldAscii(beforePolio).replace(/[^a-z]/g, "");
  if (
    prefixLetters.startsWith("d") &&
    prefixLetters.length >= 2 &&
    prefixLetters.length <= 5 &&
    levenshtein(prefixLetters, "dite") <= 2
  ) {
    return "dt_ipv";
  }

  return null;
}

function matchSwissBrandFuzzy(trimmed: string): VaccineKey | null {
  const rawTokens = foldAscii(trimmed).match(/[a-z]+/g) ?? [];
  if (rawTokens.length === 0) {
    return null;
  }

  const candidates = new Set<string>();
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (tok.length >= 5 && !LEXICON_NOISE_WORDS.has(tok)) {
      candidates.add(tok);
    }
    if (i + 1 < rawTokens.length) {
      const next = rawTokens[i + 1];
      if (tok.length >= 3 && next.length >= 3 && (tok.length >= 4 || next.length >= 4)) {
        const joined = `${tok}${next}`;
        if (joined.length >= 6) {
          candidates.add(joined);
        }
      }
    }
  }

  if (candidates.size === 0) {
    return null;
  }

  const bestSimByVaccine = new Map<VaccineKey, number>();
  for (const cand of candidates) {
    for (const entry of SWISS_BRAND_LEXICON) {
      if (Math.abs(cand.length - entry.brand.length) > 2) {
        continue;
      }
      const dist = levenshtein(cand, entry.brand);
      if (dist > 2) {
        continue;
      }
      const sim = 1 - dist / Math.max(cand.length, entry.brand.length);
      if (sim < 0.75) {
        continue;
      }
      const prev = bestSimByVaccine.get(entry.vaccine) ?? 0;
      if (sim > prev) {
        bestSimByVaccine.set(entry.vaccine, sim);
      }
    }
  }

  if (bestSimByVaccine.size === 0) {
    return null;
  }

  const ranked = Array.from(bestSimByVaccine.entries()).sort((a, b) => b[1] - a[1]);
  const [bestVaccine, bestSim] = ranked[0];
  const secondSim = ranked[1]?.[1] ?? 0;
  if (ranked.length > 1 && bestSim - secondSim < 0.12) {
    return null;
  }

  return bestVaccine;
}

/**
 * Classifies a vaccine entry strictly from the product/sticker text, never from the page heading.
 */
export function classifyVaccine(productRaw: string | null): VaccineClassification {
  if (!productRaw) {
    return { vaccine: "unknown", matched: false, fuzzy: false, unclearReason: "missing product text", unclearCode: "product_missing" };
  }

  const trimmed = productRaw.trim();
  if (!trimmed || /[…?]/.test(trimmed) || trimmed.replace(/[^a-z0-9]/gi, "").length < 2) {
    return { vaccine: "unknown", matched: false, fuzzy: false, unclearReason: "blurred or truncated product text", unclearCode: "product_truncated" };
  }

  // If ".." appears in a product string (e.g. truncated "Dukor.. 2x"), reject unless an intact
  // unambiguous single-vaccine Swiss brand word exists outside the ".." token (e.g. "Comirnaty xBB..s").
  if (/\.\./.test(trimmed)) {
    const intactTokens = trimmed
      .split(/\s+/)
      .filter((tok) => !/\.\./.test(tok))
      .join(" ");
    if (intactTokens) {
      const intactLower = foldAscii(intactTokens);
      for (const entry of SWISS_BRAND_LEXICON) {
        if (new RegExp(`\\b${entry.brand}\\b`, "i").test(intactLower)) {
          return { vaccine: entry.vaccine, matched: true, fuzzy: false, unclearReason: null, unclearCode: null };
        }
      }
    }
    return { vaccine: "unknown", matched: false, fuzzy: false, unclearReason: "blurred or truncated product text", unclearCode: "product_truncated" };
  }

  for (const rule of VACCINE_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(trimmed))) {
      return { vaccine: rule.vaccine, matched: true, fuzzy: false, unclearReason: null, unclearCode: null };
    }
  }

  const dtpPolioFuzzy = matchHistoricalDtpPolioFuzzy(trimmed);
  if (dtpPolioFuzzy) {
    return { vaccine: dtpPolioFuzzy, matched: true, fuzzy: true, unclearReason: null, unclearCode: null };
  }

  const brandFuzzy = matchSwissBrandFuzzy(trimmed);
  if (brandFuzzy) {
    return { vaccine: brandFuzzy, matched: true, fuzzy: true, unclearReason: null, unclearCode: null };
  }

  return { vaccine: "unknown", matched: false, fuzzy: false, unclearReason: "unrecognized vaccine product", unclearCode: "product_unrecognized" };
}

/**
 * Earliest clinically plausible calendar year for modern vaccines that did not exist before
 * initial regulatory approval (e.g. COVID-19 mRNA/vector 2020, recombinant Shingrix 2017, RSV 2023).
 * Used to trigger Stage-2 year verification and prevent silent OCR year misreads (e.g. 2025 -> 2002).
 */
export function vaccineEarliestYear(vaccine: VaccineKey): number | null {
  switch (vaccine) {
    case "covid_19":
      return 2020;
    case "herpes_zoster":
      return 2017;
    case "rsv":
      return 2023;
    default:
      return null;
  }
}
