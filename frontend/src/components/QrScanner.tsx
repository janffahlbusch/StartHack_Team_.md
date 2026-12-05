import { useEffect, useRef, useState } from 'react';
import { createQrReader, importConsultationQr } from '../api/consultationQr';
import { evaluate } from '../api/engine';
import { DICTS } from '../i18n';
import { useStore } from '../store';
import { Button, Icon, IconButton } from './ui';

type CameraState = 'opening' | 'ready' | 'unavailable';
type ImportState = 'idle' | 'reading' | 'unavailable' | 'failed';

/** Pause between two reads of the live camera. Short enough to feel instant, long enough to spare the battery. */
const SCAN_INTERVAL_MS = 120;

export function QrScanner({ onClose }: { onClose: () => void }) {
  const lang = useStore((s) => s.lang);
  const showImportedResults = useStore((s) => s.showImportedResults);
  const t = DICTS[lang].ui;
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const pending = useRef<AbortController | null>(null);
  /** The last code that failed to import, so the loop does not retry it on every frame. */
  const rejected = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [camera, setCamera] = useState<CameraState>('opening');
  const [reading, setReading] = useState<ImportState>('idle');

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      pending.current?.abort();
      element?.close();
    };
  }, []);

  useEffect(() => {
    const video = preview.current;
    if (!video) return;
    let disposed = false;
    let stream: MediaStream | undefined;
    const cameraEnded = () => setCamera('unavailable');
    const stop = () => stream?.getTracks().forEach((track) => {
      track.removeEventListener('ended', cameraEnded);
      track.stop();
    });

    async function start(video: HTMLVideoElement) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          // A higher resolution lets the phone stay far enough away to focus on a code shown on a screen.
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (disposed) {
          stop();
          return;
        }
        stream.getVideoTracks().forEach((track) => {
          track.addEventListener('ended', cameraEnded);
          void keepFocusing(track);
        });
        video.srcObject = stream;
        await video.play();
        if (!disposed) setCamera('ready');
      } catch {
        stop();
        if (!disposed) setCamera('unavailable');
      }
    }

    queueMicrotask(() => {
      if (!disposed) void start(video);
    });
    return () => {
      disposed = true;
      stop();
      video.srcObject = null;
    };
  }, [attempt]);

  // Read the live camera until a code is found: no button, the code is taken as soon as it is seen.
  useEffect(() => {
    const video = preview.current;
    if (camera !== 'ready' || !video) return;
    const read = createQrReader();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    async function tick(video: HTMLVideoElement) {
      if (stopped) return;
      if (!pending.current) {
        const text = await read(video).catch(() => null);
        if (!stopped && text && text !== rejected.current) await importCode(text);
      }
      if (!stopped) timer = setTimeout(() => void tick(video), SCAN_INTERVAL_MS);
    }

    void tick(video);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // importCode only reads refs and stable store actions.
  }, [camera]);

  async function importCode(text: string) {
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setReading('reading');
    try {
      const imported = await importConsultationQr(text, signal);
      if (signal.aborted) return;
      if (!imported) {
        rejected.current = text;
        setReading('unavailable');
        return;
      }
      const request = { input: { ...imported.input, language: lang === 'it' ? 'en' as const : lang } };
      const response = await evaluate(request);
      if (signal.aborted) return;
      if (response.validation_errors?.length) throw new Error('Invalid consultation');
      navigator.vibrate?.(40);
      showImportedResults(request, response, imported.warnings);
    } catch {
      if (!signal.aborted) {
        rejected.current = text;
        setReading('failed');
      }
    } finally {
      pending.current = null;
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="qr-scanner-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border border-line bg-surface p-5 text-fg shadow-2xl backdrop:bg-black/70 sm:p-7"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="qr-scanner-title" className="text-2xl font-semibold tracking-tight">{t.qr.scannerTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.qr.scannerHint}</p>
        </div>
        <IconButton onClick={onClose} aria-label={t.close} title={t.close}><Icon.cross /></IconButton>
      </div>

      <div className="relative mt-5 flex aspect-[16/10] items-center justify-center overflow-hidden rounded-2xl bg-black">
        <video ref={preview} autoPlay muted playsInline className="h-full w-full object-contain" hidden={camera !== 'ready'} />
        {camera === 'ready' ? (
          <div className="pointer-events-none absolute aspect-square w-[42%] rounded-2xl border-2 border-white/80" aria-hidden="true" />
        ) : (
          <span role="status" className="absolute px-8 text-center text-sm text-white/80">
            {camera === 'opening' ? t.qr.openingCamera : t.qr.cameraUnavailable}
          </span>
        )}
      </div>

      <div role="status" className="mt-3 text-sm text-muted empty:hidden">
        {reading === 'reading' && t.qr.reading}
        {reading === 'unavailable' && t.qr.importUnavailable}
        {reading === 'failed' && t.qr.importFailed}
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button onClick={onClose}>{t.card.cancel}</Button>
        {camera === 'unavailable' && (
          <Button variant="solid" onClick={() => { setCamera('opening'); setReading('idle'); setAttempt((n) => n + 1); }}>
            {t.retry}
          </Button>
        )}
      </div>
    </dialog>
  );
}

/** Ask for continuous autofocus where the browser exposes it; otherwise some phones lock focus once at start. */
async function keepFocusing(track: MediaStreamTrack) {
  const capabilities = track.getCapabilities?.() as { focusMode?: string[] } | undefined;
  if (!capabilities?.focusMode?.includes('continuous')) return;
  try {
    await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] });
  } catch {
    // Focus stays as the browser chose it.
  }
}
