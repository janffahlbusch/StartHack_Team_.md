import { useEffect, useState } from 'react';
import { createConsultationQr } from '../api/consultationQr';
import { DICTS } from '../i18n';
import { useStore } from '../store';
import type { ConsultationRequest, EngineResponse } from '../types';
import { Icon, cx } from './ui';

/** `large` fills the transfer sheet; the default size sits in the questionnaire's done card. */
export function ConsultationQr({ large = false }: { large?: boolean }) {
  const request = useStore((s) => s.response && s.engine === 'idle' ? s.request : null);
  const response = useStore((s) => s.engine === 'idle' ? s.response : null);
  const lang = useStore((s) => s.lang);
  const [image, setImage] = useState<{
    request: ConsultationRequest;
    response: EngineResponse;
    url: string | null;
    reason?: 'unfinished' | 'failed';
  }>();
  const t = DICTS[lang].ui.qr;

  useEffect(() => {
    if (!request || !response) return;
    const completedRequest = request;
    const completedResponse = response;
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | null = null;

    async function load() {
      try {
        const blob = await createConsultationQr(completedRequest, signal);
        if (signal.aborted) return;
        if (blob) url = URL.createObjectURL(blob);
        setImage({ request: completedRequest, response: completedResponse, url, reason: url ? undefined : 'failed' });
      } catch (error) {
        const unfinished = error instanceof Error && error.message === 'run_not_finished';
        if (!unfinished) console.warn('Consultation QR could not be created', error);
        if (!signal.aborted) {
          setImage({ request: completedRequest, response: completedResponse, url: null, reason: unfinished ? 'unfinished' : 'failed' });
        }
      }
    }

    void load();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [request, response]);

  if (!request || !response) return null;
  const current = image?.request === request && image?.response === response ? image : undefined;
  return (
    <div className={cx('flex flex-col items-center gap-2', large ? 'w-full' : 'mt-5')}>
      {current?.url ? (
        <img src={current.url} alt={t.consultationCode} className={cx('rounded-xl bg-white', large ? 'aspect-square w-full max-w-80 p-3' : 'h-52 w-52 p-2')} />
      ) : (
        <>
          <span className={cx('grid place-items-center rounded-xl border border-dashed border-line bg-bg text-muted', large ? 'aspect-square w-full max-w-80' : 'h-28 w-28')}>
            <Icon.qr width={35} height={35} />
          </span>
          <p role="status" className="text-[13px] text-muted">
            {!current ? t.exportLoading : current.reason === 'unfinished' ? t.exportUnfinished : t.exportUnavailable}
          </p>
        </>
      )}
    </div>
  );
}
