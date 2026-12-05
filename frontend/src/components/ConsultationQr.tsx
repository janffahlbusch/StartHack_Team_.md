import { useEffect, useState } from 'react';
import { createConsultationQr } from '../api/consultationQr';
import { DICTS } from '../i18n';
import { useStore } from '../store';
import type { ConsultationRequest } from '../types';
import { Icon } from './ui';

export function ConsultationQr() {
  const request = useStore((s) => s.response && s.engine === 'idle' ? s.request : null);
  const lang = useStore((s) => s.lang);
  const [image, setImage] = useState<{ request: ConsultationRequest; url: string | null }>();
  const t = DICTS[lang].ui.qr;

  useEffect(() => {
    if (!request) return;
    const completedRequest = request;
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | null = null;

    async function load() {
      try {
        const blob = await createConsultationQr(completedRequest, signal);
        if (signal.aborted) return;
        if (blob) url = URL.createObjectURL(blob);
        setImage({ request: completedRequest, url });
      } catch {
        if (!signal.aborted) setImage({ request: completedRequest, url: null });
      }
    }

    void load();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [request]);

  if (!request) return null;
  const current = image?.request === request ? image : undefined;
  return (
    <div className="mt-5 flex flex-col items-center gap-2">
      {current?.url ? (
        <img src={current.url} alt={t.consultationCode} className="h-32 w-32 rounded-xl bg-white p-2 [image-rendering:pixelated]" />
      ) : (
        <>
          <span className="grid h-28 w-28 place-items-center rounded-xl border border-dashed border-line bg-bg text-muted">
            <Icon.qr width={35} height={35} />
          </span>
          <p role="status" className="text-[13px] text-muted">{current ? t.exportUnavailable : t.exportLoading}</p>
        </>
      )}
    </div>
  );
}
