import { assessSameVisit, evaluateVisit, loadLocalRulebook, loadRulebook, type LoadResult } from '../../../src/engine';
import { TARGETS, type Target } from '../../../src/engine/types';
import { withTranslations } from '../domain/referenceDocuments';
import { isDue } from '../domain/vaccines';
import type { ConsultationRequest, EngineResponse, RequiredInput } from '../types';

let pendingRulebook: Promise<LoadResult> | undefined;

export function getRulebook(): Promise<LoadResult> {
  pendingRulebook ??= loadRulebook().then(async (result) => {
    // Local development without Supabase keys: fall back to the local rulebook build
    // (npm run rules:evidence). Production keeps requiring a verified published rulebook.
    // If the local build is missing too, keep the original error (e.g. 'unreachable').
    if (!result.ok && import.meta.env.DEV) {
      const local = await loadLocalRulebook();
      if (local.ok) result = local;
    }
    if (!result.ok) pendingRulebook = undefined;
    return result;
  });
  return pendingRulebook;
}

export async function evaluate(request: ConsultationRequest): Promise<EngineResponse> {
  const loaded = await getRulebook();
  if (!loaded.ok) throw new Error(loaded.error);
  const visit = evaluateVisit(request.input, loaded.rulebook, { rulebook_sha256: loaded.sha256 });
  const sources = withTranslations(Object.fromEntries(loaded.rulebook.sources.map((source) => [source.id, source])));
  const required = new Map<string, RequiredInput>();

  for (const result of visit.results) {
    if (result.result !== 'follow_up_question') continue;
    const { field, source } = result.question;
    const item: RequiredInput = required.get(field) ?? {
      field,
      blocking: true,
      affects: [] as Target[],
      sources: [],
    };
    item.affects.push(result.vaccine);
    const citation = source && sources[source];
    if (citation && !item.sources.some((s) => s.id === citation.id)) {
      item.sources.push(citation);
    }
    required.set(field, item);
  }
  // The full counter screen assesses every vaccine. A joint visit only concerns doses due now.
  const same_visit = request.input.question.vaccines.length === TARGETS.length
    ? assessSameVisit(visit.results.filter(isDue))
    : visit.same_visit;
  return { ...visit, same_visit, required_inputs: [...required.values()], sources, infoMessages: loaded.rulebook.messages };
}

/** Version and hash of the rulebook in use, or null when it cannot be loaded. */
export async function currentRulebook(): Promise<{ rules_version: string; rulebook_sha256: string } | null> {
  const loaded = await getRulebook().catch(() => null);
  return loaded?.ok ? { rules_version: loaded.rulebook.version, rulebook_sha256: loaded.sha256 } : null;
}
