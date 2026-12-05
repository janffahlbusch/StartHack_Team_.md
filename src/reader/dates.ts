import type { Confidence } from "../engine/types";
import { TODAY } from "../settings";

export interface ParsedDate {
  date: string | null;
  date_precision: "day" | "month" | "year" | null;
  issues: string[];
  confidenceCap: Confidence;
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
      issues: ["missing date"],
      confidenceCap: "low",
    };
  }

  const today = opts?.today ?? TODAY;
  const todayYear = Number(today.slice(0, 4));
  const birthYear = opts?.birthYear ?? null;
  const trimmedRaw = raw.trim();

  // Reject dates with a dropped digit indicated by an isolated single digit before a separator or at the end (e.g. "30.1 .07", "04.03. 0 2").
  if (/[./]\s*\d\s+\d$/.test(trimmedRaw) || /[./]\s*\d\s+[./]/.test(trimmedRaw)) {
    return {
      date: null,
      date_precision: null,
      issues: ["unreadable or invalid date"],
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
        issues: [],
        confidenceCap: "high",
      };
    }
  }

  // Year-only date (e.g., "1977", "1968", "1996")
  const yearOnly = cleaned.match(/^(\d{4})$/);
  if (yearOnly) {
    const year = Number(yearOnly[1]);
    if (year >= 1900 && year <= todayYear) {
      const issues = ["year-only date"];
      let confidenceCap: Confidence = "medium";
      if (birthYear && year < birthYear) {
        issues.push("date precedes recorded birth year");
        confidenceCap = "low";
      }
      return {
        date: String(year),
        date_precision: "year",
        issues,
        confidenceCap,
      };
    }
    return {
      date: null,
      date_precision: null,
      issues: ["unreadable or out-of-range year"],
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
        issues: ["unreadable or missing day in date"],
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
      issues: ["unreadable or invalid date"],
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
      issues: ["unreadable or invalid date"],
      confidenceCap: "low",
    };
  }

  const iso = `${year}-${pad2(month)}-${pad2(day)}`;
  if (iso > today) {
    return {
      date: null,
      date_precision: null,
      issues: ["date out of plausible range"],
      confidenceCap: "low",
    };
  }

  const issues: string[] = [];
  let confidenceCap: Confidence = "high";

  if (birthYear && year < birthYear) {
    issues.push("date precedes recorded birth year");
    confidenceCap = "low";
  }

  if (sep1 === "/" || sep2 === "/") {
    issues.push(isTwoDigitYear ? "slash date format, read as D/M/YY" : "slash date format");
    confidenceCap = "medium";
  } else if (isTwoDigitYear && dayStr.length === 1 && monthStr.length === 1) {
    issues.push("short date format, read as D.M.YY");
    confidenceCap = "medium";
  }

  return {
    date: iso,
    date_precision: "day",
    issues,
    confidenceCap,
  };
}
