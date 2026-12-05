import { useState } from 'react';
import { CANTON_BY_CODE } from '../domain/vaccines';
import { basicsMissing, useStore } from '../store';

/**
 * Downloads the one-page A4 handout the person takes home. Built entirely in the
 * browser; jsPDF and the handout copy load only when the download starts.
 */
export function usePatientHandout() {
  const lang = useStore((s) => s.lang);
  const response = useStore((s) => s.response);
  const engine = useStore((s) => s.engine);
  const values = useStore((s) => s.values);
  const answered = useStore((s) => s.answered);
  const [busy, setBusy] = useState(false);

  const ready = !!response && engine !== 'loading' && basicsMissing(answered).length === 0;

  const download = async () => {
    if (!response) return;
    setBusy(true);
    try {
      const [{ buildPatientOnePagerData }, { generatePatientOnePagerPdf }, { defaultPatientLanguage }] = await Promise.all([
        import('../../../src/patient/model'),
        import('../../../src/patient/pdf'),
        import('../../../src/patient/explainers'),
      ]);
      const canton = String(values.canton ?? 'ZH');
      // The handout is written in German, French and English; Italian falls back to the canton's language.
      const language = lang === 'it' ? defaultPatientLanguage(canton) : lang;
      const data = buildPatientOnePagerData({
        visit: response,
        canton,
        cantonName: CANTON_BY_CODE[canton]?.name,
        birthDate: (values.birth_date as string | undefined) ?? null,
        language,
      });
      generatePatientOnePagerPdf(data).download();
    } finally {
      setBusy(false);
    }
  };

  return { ready, busy, download };
}
