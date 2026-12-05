import jsQR from 'jsqr';
import { createHandoff, extractToken, importHandoff, type HandoffWarning, type HistoryStep } from '../../../src/handoff';
import { displayValue, useStore } from '../store';
import type { ConsultationRequest, EngineResponse, Lang } from '../types';
import { currentRulebook, evaluate } from './engine';

export type ImportedConsultation = ConsultationRequest & { history: HistoryStep[]; warnings: HandoffWarning[] };

/**
 * Resolve the text of a scanned QR to a validated consultation. Throws when it is not a handoff QR
 * for this app. `warnings` says when the QR was made with other rules.
 */
export async function importConsultationQr(text: string, signal: AbortSignal): Promise<ImportedConsultation | null> {
  const imported = await importHandoff(text, await currentRulebook());
  if (signal.aborted) return null;
  if (!imported.ok) throw new Error(`Handoff rejected: ${imported.error}`);
  return { input: imported.input, history: imported.history, warnings: imported.warnings };
}

/**
 * Import a scanned QR or opened link and recalculate it with the current rules. Returns null when
 * aborted; throws when the code is not a valid consultation.
 */
export async function openConsultationQr(
  text: string,
  lang: Lang,
  signal: AbortSignal,
): Promise<{ request: ConsultationRequest; response: EngineResponse; history: HistoryStep[]; warnings: HandoffWarning[] } | null> {
  const imported = await importConsultationQr(text, signal);
  if (!imported) return null;
  const request = { input: { ...imported.input, language: lang === 'it' ? 'en' as const : lang } };
  const response = await evaluate(request);
  if (signal.aborted) return null;
  if (response.validation_errors?.length) throw new Error('Invalid consultation');
  return { request, response, history: imported.history, warnings: imported.warnings };
}

/**
 * The QR holds a link to this app, so any phone camera opens it. The token sits after `#`, which
 * browsers never send to the server: the consultation stays on the device that opens it.
 */
function handoffLinkBase(): string {
  return `${location.origin}${location.pathname}`;
}

/**
 * If the page was opened from a consultation link (`#h=<token>`), return that link and remove the
 * token from the address bar and history, so a reload or a shared URL does not carry it.
 */
export function takeHandoffFromUrl(): string | null {
  const { hash, search } = location;
  const link = location.href;
  if (!extractToken(hash) && !/[?&]h=/.test(search)) return null;
  const params = new URLSearchParams(search);
  params.delete('h');
  const query = params.toString();
  history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}`);
  return link;
}

/** Return a QR image (SVG) for a completed consultation. Throws while questions are still open. */
export async function createConsultationQr(request: ConsultationRequest, signal: AbortSignal): Promise<Blob | null> {
  const { response } = useStore.getState();
  if (!response || signal.aborted) return null;
  const { qr_svg } = await createHandoff(request.input, questionHistory(), response, handoffLinkBase());
  return new Blob([qr_svg], { type: 'image/svg+xml' });
}

/** The answered questions in the order they appear in the conversation. Doses travel in `input.entries`. */
function questionHistory(): HistoryStep[] {
  const { screen, importedHistory, stream, values, answered } = useStore.getState();
  if (screen === 'results') return importedHistory;
  return stream.flatMap((item) =>
    item.type === 'entry' && !item.refId && answered[item.param]
      ? [{ param: item.param, value: displayValue(item.param, values) ?? null, asked: item.asked ?? null }]
      : [],
  );
}

type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> };
type BarcodeDetectorClass = {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?(): Promise<string[]>;
};

/**
 * Find a QR code in the current video frame, or return null. Uses the browser's native detector
 * where there is one (Chrome on Android, fast and tolerant of blur) and jsQR otherwise (Safari).
 */
export function createQrReader(): (video: HTMLVideoElement) => Promise<string | null> {
  let native: Promise<BarcodeDetectorLike | null> | undefined;
  const canvas = document.createElement('canvas');

  async function nativeDetector() {
    const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
    if (!Detector) return null;
    try {
      const formats = await Detector.getSupportedFormats?.();
      if (formats && !formats.includes('qr_code')) return null;
      return new Detector({ formats: ['qr_code'] });
    } catch {
      return null;
    }
  }

  return async (video) => {
    const { videoWidth: width, videoHeight: height } = video;
    if (!width || !height) return null;

    native ??= nativeDetector();
    const detector = await native;
    if (detector) {
      try {
        const [code] = await detector.detect(video);
        return code?.rawValue || null;
      } catch {
        native = Promise.resolve(null);
      }
    }

    // jsQR: read the centred square at full camera resolution so dense codes keep their modules.
    const side = Math.min(width, height);
    canvas.width = side;
    canvas.height = side;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(video, (width - side) / 2, (height - side) / 2, side, side, 0, 0, side, side);
    const { data } = context.getImageData(0, 0, side, side);
    return jsQR(data, side, side, { inversionAttempts: 'dontInvert' })?.data ?? null;
  };
}
