import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadRulebook } from '../../../src/engine';
import { TARGETS } from '../../../src/engine/types';
import { RULEBOOK } from '../../../tests/engine/fixtures';

vi.mock('../../../src/engine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/engine')>()),
  loadRulebook: vi.fn(),
}));

beforeEach(() => {
  vi.resetModules();
  vi.mocked(loadRulebook).mockReset();
  vi.mocked(loadRulebook).mockResolvedValue({ ok: true, rulebook: RULEBOOK, published_at: null, sha256: 'test-sha' });
  vi.stubGlobal('location', { origin: 'https://example.test', pathname: '/', href: 'https://example.test/', hash: '', search: '' });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('consultation QR export & re-share', () => {
  it('creates a QR when the user answered Unknown to a nullable follow-up and can re-share after import', async () => {
    const { evaluate } = await import('./engine');
    const { createConsultationQr, openConsultationQr } = await import('./consultationQr');
    const { useStore } = await import('../store');

    useStore.getState().reset();
    // Complete all basics and follow-ups, answering Unknown (null) to risk_conditions (the exact bug case).
    const request = {
      input: {
        pharmacy_canton: 'ZH',
        language: 'en' as const,
        today: '2026-12-05',
        birth_date: '1959-08-02',
        age: null,
        history_known: true,
        entries: [],
        question: { vaccines: [...TARGETS] },
        conditions: {
          pregnant: false,
          immunodeficient: false,
          autoimmune: false,
          healthy_for_pharmacy: true,
          risk_conditions: null,
          indications: {
            influenza_risk: false,
            covid_risk: false,
            pneumo_risk: false,
            rsv_high_risk: false,
            rsv_very_high_risk: false,
            men_risk: false,
          },
          contraindication_or_allergy_noted: false,
          post_exposure: false,
          tbe_exposure: true,
          tbe_series_verified: null,
          work_or_travel: false,
          covid_infection_date: 'none',
        },
      },
    };
    const response = await evaluate(request);
    expect(response.required_inputs.map((i) => i.field)).toContain('conditions.risk_conditions');

    useStore.setState({
      screen: 'questionnaire',
      request,
      response,
      engine: 'idle',
      values: { ...useStore.getState().values, 'conditions.risk_conditions': null },
      answered: { 'conditions.risk_conditions': true },
      stream: [{ id: 'q1', type: 'entry', param: 'conditions.risk_conditions', asked: 'engine' }],
    });

    const blob = await createConsultationQr(request, new AbortController().signal);
    expect(blob).not.toBeNull();
    const svg = await blob!.text();
    expect(svg).toMatch(/^<svg/);

    // Now verify that importing and re-sharing from the results screen keeps history and also builds a QR.
    const { createHandoff } = await import('../../../src/handoff');
    const handoff = await createHandoff(
      request.input,
      [{ param: 'conditions.risk_conditions', value: null, asked: 'engine' }],
      response,
      'https://example.test/',
    );
    const opened = await openConsultationQr(handoff.qr_text, 'en', new AbortController().signal);
    expect(opened).not.toBeNull();
    expect(opened!.history).toEqual([{ param: 'conditions.risk_conditions', value: null, asked: 'engine' }]);

    useStore.getState().showImportedResults(opened!.request, opened!.response, opened!.warnings, opened!.history);
    const reshared = await createConsultationQr(opened!.request, new AbortController().signal);
    expect(reshared).not.toBeNull();
    expect(await reshared!.text()).toMatch(/^<svg/);

    // Importing a consultation also enables PDF handout export using the imported patient's canton and birth date.
    const { resolveHandoutContext } = await import('../components/PatientHandout');
    useStore.setState({ values: { canton: 'GE', birth_date: '2000-01-01' }, answered: {} });
    expect(resolveHandoutContext(useStore.getState())).toEqual({
      ready: true,
      canton: 'ZH',
      birthDate: '1959-08-02',
    });
  });
});
