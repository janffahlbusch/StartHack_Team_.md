import { useSyncExternalStore } from 'react';
import { LANGS, type Lang } from '../types';

/**
 * "Why this question?" texts, one Supabase row per question field and language
 * (table `question_reasons`, public read-only). Only copy is fetched; patient data
 * never leaves the browser. Without keys or on a network error the card simply
 * shows no reason text.
 */

export type QuestionReasons = Record<Lang, Record<string, string>>;

interface Row {
  field: string;
  lang: string;
  reason: string;
}

const empty = (): QuestionReasons => Object.fromEntries(LANGS.map((l) => [l, {}])) as QuestionReasons;

export function toReasons(rows: unknown): QuestionReasons {
  const out = empty();
  if (!Array.isArray(rows)) return out;
  for (const row of rows as Partial<Row>[]) {
    if (typeof row?.field !== 'string' || typeof row.reason !== 'string') continue;
    if (!(LANGS as readonly string[]).includes(row.lang as string)) continue;
    out[row.lang as Lang][row.field] = row.reason;
  }
  return out;
}

export async function fetchQuestionReasons(
  env: { url?: string; anonKey?: string } = {
    url: import.meta.env.VITE_SUPABASE_URL,
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
  },
  fetchImpl: typeof fetch = fetch,
): Promise<QuestionReasons> {
  if (!env.url || !env.anonKey) return empty();
  try {
    const res = await fetchImpl(`${env.url}/rest/v1/question_reasons?select=field,lang,reason`, {
      signal: AbortSignal.timeout(10000),
      headers: { apikey: env.anonKey, Authorization: `Bearer ${env.anonKey}` },
    });
    if (!res.ok) return empty();
    return toReasons(await res.json());
  } catch {
    return empty();
  }
}

let current: QuestionReasons = empty();
let started = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    void fetchQuestionReasons().then((reasons) => {
      current = reasons;
      listeners.forEach((l) => l());
    });
  }
  return () => listeners.delete(listener);
}

/** The reasons for one language, keyed by question field. Loads once per page. */
export function useQuestionReasons(lang: Lang): Record<string, string> {
  return useSyncExternalStore(subscribe, () => current)[lang];
}
