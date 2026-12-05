import { useState } from 'react';
import { CANTON_BY_CODE } from '../domain/vaccines';
import { basicsMissing, useStore } from '../store';

/** Resolve the handout inputs for either a live questionnaire or an imported QR result. */
export function resolveHandoutContext(state: Pick<ReturnType<typeof useStore.getState>, 'screen' | 'request' | 'response' | 'engine' | 'values' | 'answered'>) {
  const imported = state.screen === 'results';
  const ready = !!state.response && state.engine !== 'loading' && (imported || basicsMissing(state.answered).length === 0);
  const canton = (imported ? state.request.input.pharmacy_canton : String(state.values.canton ?? '')) || 'ZH';
  const birthDate = (imported ? state.request.input.birth_date : (state.values.birth_date as string | undefined)) ?? null;
  return { ready, canton, birthDate };
}

/**
 * Downloads the one-page A4 handout the person takes home. Built entirely in the
 * browser; jsPDF and the handout copy load only when the download starts.
 */
export function usePatientHandout() {
  const screen = useStore((s) => s.screen);
  const lang = useStore((s) => s.lang);
  const request = useStore((s) => s.request);
  const response = useStore((s) => s.response);
  const engine = useStore((s) => s.engine);
  const values = useStore((s) => s.values);
  const answered = useStore((s) => s.answered);
  const [busy, setBusy] = useState(false);

  const { ready, canton, birthDate } = resolveHandoutContext({ screen, request, response, engine, values, answered });

  const download = async () => {
    if (!response) return;
    setBusy(true);
    try {
      const [{ buildPatientOnePagerData }, { generatePatientOnePagerPdf }, { defaultPatientLanguage }] = await Promise.all([
        import('../../../src/patient/model'),
        import('../../../src/patient/pdf'),
        import('../../../src/patient/explainers'),
      ]);
      // The handout is written in German, French and English; Italian falls back to the canton's language.
      const language = lang === 'it' ? defaultPatientLanguage(canton) : lang;
      const data = buildPatientOnePagerData({
        visit: response,
        canton,
        cantonName: CANTON_BY_CODE[canton]?.name,
        birthDate,
        language,
      });
      generatePatientOnePagerPdf(data).download();
    } finally {
      setBusy(false);
    }
  };

  return { ready, busy, download };
}
