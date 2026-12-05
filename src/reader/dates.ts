import type { Confidence, ReaderIssue, ReaderIssueCode } from "../engine/types";
import { TODAY } from "../settings";
import { issue, issueText } from "./issues";

export interface ParsedDate {
  date: string | null;
  date_precision: "day" | "month" | "year" | null;
  issues: string[];
  issueCodes: ReaderIssue[];
  confidenceCap: Confidence;
}

function withIssues(codes: ReaderIssueCode[]): Pick<ParsedDate, "issues" | "issueCodes"> {
  const issueCodes = codes.map((code) => issue(code));
  return { issues: issueCodes.map(issueText), issueCodes };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

const MONTH_NAME_MAP: Readonly<Record<string, number>> = {
  // German
  jan: 1,
  jaen: 1,
  januar: 1,
  feb: 2,
  febr: 2,
  februar: 2,
  mrz: 3,
  mar: 3,
  maerz: 3,
  marz: 3,
  apr: 4,
  april: 4,
  mai: 5,
  may: 5,
  jun: 6,
  juni: 6,
  jul: 7,
  juli: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  nov: 11,
  november: 11,
  dez: 12,
  dezember: 12,
  // French
  janv: 1,
  janvier: 1,
  fev: 2,
  fevr: 2,
  fevrier: 2,
  mars: 3,
  avr: 4,
  avril: 4,
  juin: 6,
  juil: 7,
  juillet: 7,
  aout: 8,
  septembre: 9,
  oct: 10,
  octobre: 10,
  novembre: 11,
  dec: 12,
  decembre: 12,
  // Italian
  gen: 1,
  gennaio: 1,
  febb: 2,
  febbraio: 2,
  marzo: 3,
  aprile: 4,
  mag: 5,
  maggio: 5,
  giu: 6,
  giugno: 6,
  lug: 7,
  luglio: 7,
  ago: 8,
  agosto: 8,
  sett: 9,
  settembre: 9,
  ott: 10,
  ottobre: 10,
  dic: 12,
  dicembre: 12,
};

function parseWrittenMonth(token: string): number | null {
  const folded = token
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]/g, "");
  return MONTH_NAME_MAP[folded] ?? null;
}

function expandTwoDigitYear(yy: number, todayYear: number, birthYear?: number | null): number {
  const pivot = todayYear % 100;
  let year = yy <= pivot ? 2000 + yy : 1900 + yy;
  if (birthYear && year < birthYear && yy <= pivot + 5) {
    year = 2000 + yy;
  }
  if (year > todayYear && 1900 + yy >= (birthYear ?? 1900)) {
    year = 1900 + yy;
  }
  return year;
}

/**
 * Parses Swiss handwritten or printed dates without guessing missing components.
 */
export function parseSwissDate(
  raw: string | null,
  opts?: { birthYear?: number | null; today?: string },
): ParsedDate {
  if (!raw || !raw.trim()) {
    return {
      date: null,
      date_precision: null,
      ...withIssues(["date_missing"]),
      confidenceCap: "low",
    };
  }

  const today = opts?.today ?? TODAY;
  const todayYear = Number(today.slice(0, 4));
  const birthYear = opts?.birthYear ?? null;
  const trimmedRaw = raw.trim();

  // Written DE/FR/IT month dates (e.g., "12. MRZ. 2024", "02. JUNI 1996", "7. Mai 76", "22. APR. 2021")
  const writtenMonthMatch = trimmedRaw.match(
    /^(\d{1,2}|\d\s+\d)\s*\.?\s*([A-Za-zÀ-ÿ]{3,10})\.?\s*(\d{2}|\d{4})$/,
  );
  if (writtenMonthMatch) {
    const day = Number(writtenMonthMatch[1].replace(/\s+/g, ""));
    const month = parseWrittenMonth(writtenMonthMatch[2]);
    const yearStr = writtenMonthMatch[3];
    if (month !== null) {
      const year =
        yearStr.length === 2
          ? expandTwoDigitYear(Number(yearStr), todayYear, birthYear)
          : Number(yearStr);
      if (isValidCalendarDate(year, month, day) && year >= 1900) {
        const iso = `${year}-${pad2(month)}-${pad2(day)}`;
        if (iso <= today) {
          const issues: ReaderIssueCode[] = [];
          let confidenceCap: Confidence = "high";
          if (birthYear && year < birthYear) {
            issues.push("date_before_birth");
            confidenceCap = "low";
          }
          return {
            date: iso,
            date_precision: "day",
            ...withIssues(issues),
            confidenceCap,
          };
        }
        return {
          date: null,
          date_precision: null,
          ...withIssues(["date_out_of_range"]),
          confidenceCap: "low",
        };
      }
    }
  }

  // Space-separated full DD MM YYYY date (e.g. stamped/handwritten "01 02 1996" where dots are faint)
  const spacedFullMatch = trimmedRaw.match(/^(\d{2})\s+(\d{2})\s+(\d{4})$/);
  if (spacedFullMatch) {
    const day = Number(spacedFullMatch[1]);
    const month = Number(spacedFullMatch[2]);
    const year = Number(spacedFullMatch[3]);
    if (isValidCalendarDate(year, month, day) && year >= 1900) {
      const iso = `${year}-${pad2(month)}-${pad2(day)}`;
      if (iso <= today) {
        const issues: ReaderIssueCode[] = [];
        let confidenceCap: Confidence = "high";
        if (birthYear && year < birthYear) {
          issues.push("date_before_birth");
          confidenceCap = "low";
        }
        return {
          date: iso,
          date_precision: "day",
          ...withIssues(issues),
          confidenceCap,
        };
      }
    }
  }

  // Reject dates with a dropped digit indicated by an isolated single digit before a separator or at the end (e.g. "30.1 .07", "04.03. 0 2").
  if (/[./]\s*\d\s+\d$/.test(trimmedRaw) || /[./]\s*\d\s+[./]/.test(trimmedRaw)) {
    return {
      date: null,
      date_precision: null,
      ...withIssues(["date_unreadable"]),
      confidenceCap: "low",
    };
  }

  const cleaned = trimmedRaw.replace(/\s+/g, "");

  // ISO date already formatted (e.g., 1992-03-14)
  const isoMatch = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (isValidCalendarDate(year, month, day) && year >= 1900 && `${year}-${pad2(month)}-${pad2(day)}` <= today) {
      return {
        date: `${year}-${pad2(month)}-${pad2(day)}`,
        date_precision: "day",
        ...withIssues([]),
        confidenceCap: "high",
      };
    }
  }

  // Year-only date (e.g., "1977", "1968", "1996")
  const yearOnly = cleaned.match(/^(\d{4})$/);
  if (yearOnly) {
    const year = Number(yearOnly[1]);
    if (year >= 1900 && year <= todayYear) {
      const issues: ReaderIssueCode[] = ["date_year_only"];
      let confidenceCap: Confidence = "medium";
      if (birthYear && year < birthYear) {
        issues.push("date_before_birth");
        confidenceCap = "low";
      }
      return {
        date: String(year),
        date_precision: "year",
        ...withIssues(issues),
        confidenceCap,
      };
    }
    return {
      date: null,
      date_precision: null,
      ...withIssues(["date_year_unreadable"]),
      confidenceCap: "low",
    };
  }

  // Missing or unreadable day with known month and year (e.g., "?.06.2013", "??.06.2013", ".06.2013", "06.2013")
  const monthYearMatch = cleaned.match(/^(?:[?\uFFFD*]+|\.{0,2})[./](\d{1,2})[./](\d{4})$/) ?? cleaned.match(/^(\d{1,2})[./](\d{4})$/);
  if (monthYearMatch) {
    const month = Number(monthYearMatch[1]);
    const year = Number(monthYearMatch[2]);
    if (month >= 1 && month <= 12 && year >= 1900 && year <= todayYear) {
      return {
        date: `${year}-${pad2(month)}`,
        date_precision: "month",
        ...withIssues(["date_day_missing"]),
        confidenceCap: "low",
      };
    }
  }

  // Day-Month-Year with dots or slashes (or mixed separator like 3.4/15)
  const dmyMatch = cleaned.match(/^(\d{1,2})([./])(\d{1,2})([./])(\d{2}|\d{4})$/);
  if (!dmyMatch) {
    return {
      date: null,
      date_precision: null,
      ...withIssues(["date_unreadable"]),
      confidenceCap: "low",
    };
  }

  const dayStr = dmyMatch[1];
  const sep1 = dmyMatch[2];
  const monthStr = dmyMatch[3];
  const sep2 = dmyMatch[4];
  const yearStr = dmyMatch[5];

  const day = Number(dayStr);
  const month = Number(monthStr);
  const isTwoDigitYear = yearStr.length === 2;
  const year = isTwoDigitYear
    ? expandTwoDigitYear(Number(yearStr), todayYear, birthYear)
    : Number(yearStr);

  if (!isValidCalendarDate(year, month, day) || year < 1900) {
    return {
      date: null,
      date_precision: null,
      ...withIssues(["date_unreadable"]),
      confidenceCap: "low",
    };
  }

  const iso = `${year}-${pad2(month)}-${pad2(day)}`;
  if (iso > today) {
    return {
      date: null,
      date_precision: null,
      ...withIssues(["date_out_of_range"]),
      confidenceCap: "low",
    };
  }

  const issues: ReaderIssueCode[] = [];
  let confidenceCap: Confidence = "high";

  if (birthYear && year < birthYear) {
    issues.push("date_before_birth");
    confidenceCap = "low";
  }

  if (sep1 === "/" || sep2 === "/") {
    issues.push(isTwoDigitYear ? "date_slash_short_year" : "date_slash");
    confidenceCap = "medium";
  } else if (isTwoDigitYear && dayStr.length === 1 && monthStr.length === 1) {
    issues.push("date_short");
    confidenceCap = "medium";
  }

  return {
    date: iso,
    date_precision: "day",
    ...withIssues(issues),
    confidenceCap,
  };
}
