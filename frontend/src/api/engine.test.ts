import { beforeEach, describe, expect, it, vi } from 'vitest';
import { entryReviewImpact, loadRulebook, type Rulebook } from '../../../src/engine';
import { buildPayload, entryReviewFields, type StoredDose } from '../domain/payload';
import { entry, person, RULEBOOK } from '../../../tests/engine/fixtures';
import { TARGETS } from '../../../src/engine/types';

vi.mock('../../../src/engine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/engine')>()),
  loadRulebook: vi.fn(),
}));

const source = { id: 'tbe', document: 'Test rulebook', publisher: 'Test', version: '1', date: '2026-12-02',
  doc_id: 'fixture', file: 'fixture.pdf', section: 'TBE', locator: { pdf_page: 1 }, quote: 'Fixture passage.', url: null };
const scheduleSource = { ...source, id: 'IMPFPLAN_3.1A_TBE_SCHEDULE', locator: { pdf_page: 22 } };
const param = <T>(value: T) => ({ value, source: source.id });
const rules: Rulebook = {
  schema_version: 1,
  version: 'test',
  frozen: '2026-12-02',
  insurance_as_of: '2027-01-01',
  vaccines: {
    tbe: {
      entry_vaccines: ['tbe'],
      cantonal_key: 'tbe',
      risk_area: param(true),
      no_exposure: param(true),
      recommended_from_age: param(3),
      basic_doses: param(3),
      booster_interval_years: param(10),
      dose_offsets_months_from_first: param([0, 1, 12]),
      insurance: { from_age: param(3), schedule: param(null), work: param(false) },
    },
  },
  canton_conditions: {
    ZH: { excludes: [], healthy_only: false, warnings: [], source: 'tbe' },
    VD: { excludes: [], healthy_only: false, warnings: [], source: 'tbe' },
  },
  cantonal: {
    cantons: {},
    rules: (['ZH', 'VD'] as const).map((canton) => ({
      canton, vaccine: 'tbe', permission: canton === 'ZH' ? 'allowed' : 'follow_up_only',
      min_age: 16, prescription: null, note: null, status: null, url: null, source: null, source_date: null,
    })),
  },
  sources: [source, scheduleSource],
};

const doses: StoredDose[] = ['2015-04-03', '2015-05-08', '2016-01-19'].map((date, i) => ({
  id: `dose-${i}`, vaccine: 'tbe', date, date_precision: 'day', product: null, confidence: 'high', confirmed: true, origin: 'scan',
}));

function request() {
  const payload = buildPayload({
    lang: 'fr',
    doses,
    values: {
      canton: 'ZH', consultation_date: '2026-12-05', birth_date: '1992-03-14', history_known: true,
      'conditions.tbe_exposure': true, 'conditions.pregnant': false, 'conditions.immunodeficient': false,
      'conditions.post_exposure': false, 'conditions.contraindication_or_allergy_noted': false,
    },
  });
  payload.input.question.vaccines = ['tbe'];
  return payload;
}

beforeEach(() => {
  vi.resetModules();
  vi.mocked(loadRulebook).mockReset();
  vi.mocked(loadRulebook).mockResolvedValue({ ok: true, rulebook: rules, published_at: null, sha256: 'test-sha' });
});

describe('frontend rule engine integration', () => {
  it('assesses a joint visit for named due doses without treating every vaccine as part of the visit', async () => {
    vi.mocked(loadRulebook).mockResolvedValue({ ok: true, rulebook: RULEBOOK, published_at: null, sha256: 'test-sha' });
    const { evaluate } = await import('./engine');
    const input = person({
      age: 70,
      question: { vaccines: [...TARGETS] },
      conditions: { tbe_exposure: false, indications: { rsv_high_risk: false, men_risk: false } },
      entries: [entry('covid_19', '2026-11-01'), entry('dtpa', '2024-01-01'), entry('pneumo_pcv20', '2024-01-01')],
    });

    const zh = await evaluate({ input });
    expect(zh.results).toHaveLength(TARGETS.length);
    expect(zh.same_visit).toMatchObject({ vaccines: ['influenza', 'herpes_zoster'], same_visit: 'allowed' });

    const vd = await evaluate({ input: { ...input, pharmacy_canton: 'VD', language: 'fr' } });
    expect(vd.same_visit).toMatchObject({ vaccines: ['influenza', 'herpes_zoster'], same_visit: 'unknown' });
  });

  it('presents a real follow-up before computing the same booster in two cantons', async () => {
    const { evaluate } = await import('./engine');
    const payload = request();
    const pending = await evaluate(payload);
    expect(pending.validation_errors).toEqual([]);
    expect(pending.required_inputs).toMatchObject([
      { field: 'conditions.tbe_series_verified', affects: ['tbe'], sources: [scheduleSource] },
    ]);
    payload.input.conditions.tbe_series_verified = true;
    payload.input.conditions.work_or_travel = false; // asked because basic insurance pays the booster from 2027

    const zh = await evaluate(payload);
    const vd = await evaluate({ input: { ...payload.input, language: 'de', pharmacy_canton: 'VD' } });
    expect(zh.results[0]).toMatchObject({
      result: 'answer',
      recommendation: { status: 'booster_due', reason: { params: { due_since: '2026-01-19' } } },
      pharmacy: { permission: 'allowed' },
    });
    expect(vd.results[0]).toMatchObject({ result: 'answer', pharmacy: { permission: 'follow_up_only' } });
    expect(zh.sources[source.id]).toEqual(source);
    expect(zh.rulebook_sha256).toBe('test-sha');
    expect(loadRulebook).toHaveBeenCalledTimes(1);
  });

  it('previews the same affected vaccine as the engine and updates after a correction', async () => {
    const { evaluate } = await import('./engine');
    const payload = request();
    const targets = ['tbe', 'influenza'] as const;
    const date = '2026-12-05';
    const birth = '1992-03-14';
    // A month-only last dose moves the booster date, so the engine cannot answer either.
    const incomplete = entryReviewFields({ ...doses[2], date_precision: 'month' });

    expect(entryReviewImpact(incomplete, targets, date, birth, rules)).toEqual({
      reason: 'date', targets: ['tbe'],
    });
    Object.assign(payload.input.entries[2], incomplete);
    Object.assign(payload.input.conditions, { tbe_series_verified: true, work_or_travel: false });
    expect((await evaluate(payload)).results[0]).toMatchObject({ vaccine: 'tbe', needs_review: ['dose-2'] });

    const corrected = entryReviewFields(doses[0]);
    expect(entryReviewImpact(corrected, targets, date, birth, rules)).toBeNull();
    expect(entryReviewImpact(corrected, targets, date, '2016-01-01', rules)).toEqual({
      reason: 'date', targets: ['tbe'],
    });
    expect(entryReviewImpact({ ...corrected, confirmed_by_pharmacist: false }, targets, date, birth, rules)).toEqual({
      reason: 'confirmation', targets: ['tbe'],
    });
  });

  it('keeps all requested statuses open when an entry has no exact vaccine type', async () => {
    const { evaluate } = await import('./engine');
    const payload = request();
    const targets = ['tbe', 'influenza'] as const;
    const entry = entryReviewFields({ ...doses[0], vaccine: 'pneumococcal' });
    expect(entryReviewImpact(entry, targets, '2026-12-05', null, null)).toEqual({ reason: 'vaccine', targets });

    payload.input.question.vaccines = [...targets];
    Object.assign(payload.input.entries[0], entry);
    expect((await evaluate(payload)).results).toMatchObject([
      { vaccine: 'tbe', result: 'unknown', needs_review: ['dose-0'] },
      { vaccine: 'influenza', result: 'unknown', needs_review: ['dose-0'] },
    ]);
  });

  it('keeps a partial date under review and retries an unavailable rulebook', async () => {
    vi.mocked(loadRulebook).mockResolvedValueOnce({ ok: false, error: 'unreachable' });
    const { evaluate } = await import('./engine');
    const payload = request();
    payload.input.entries[0].date = null;
    payload.input.entries[0].date_precision = 'year';
    await expect(evaluate(payload)).rejects.toThrow('unreachable');
    const recovered = await evaluate(payload);
    expect(recovered.results[0]).toMatchObject({
      result: 'unknown', needs_review: ['dose-0'], where_to_check: { key: 'check.entries_change_answer' },
    });
  });
});
