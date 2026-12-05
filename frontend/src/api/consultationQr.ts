import jsQR from 'jsqr';
import { createHandoff, importHandoff, type HandoffWarning, type HistoryStep } from '../../../src/handoff';
import { displayValue, useStore } from '../store';
import type { ConsultationRequest } from '../types';
import { currentRulebook } from './engine';

export type ImportedConsultation = ConsultationRequest & { warnings: HandoffWarning[] };

/**
 * Resolve a captured frame to a validated consultation. Throws when no readable handoff QR is in the
 * frame (the scanner asks to scan again). `warnings` says when the QR was made with other rules.
 */
export async function importConsultationQr(frame: Blob, signal: AbortSignal): Promise<ImportedConsultation | null> {
  const text = await readQr(frame);
  if (signal.aborted) return null;
  if (!text) throw new Error('No QR code in the frame');
  const imported = await importHandoff(text, await currentRulebook());
  if (!imported.ok) throw new Error(`Handoff rejected: ${imported.error}`);
  return { input: imported.input, warnings: imported.warnings };
}

/** Return a QR image (SVG) for a completed consultation. Throws while questions are still open. */
export async function createConsultationQr(request: ConsultationRequest, signal: AbortSignal): Promise<Blob | null> {
  const { response } = useStore.getState();
  if (!response || signal.aborted) return null;
  const { qr_svg } = await createHandoff(request.input, questionHistory(), response);
  return new Blob([qr_svg], { type: 'image/svg+xml' });
}

/** The answered questions in the order they appear in the conversation. Doses travel in `input.entries`. */
function questionHistory(): HistoryStep[] {
  const { stream, values, answered } = useStore.getState();
  return stream.flatMap((item) =>
    item.type === 'entry' && !item.refId && answered[item.param]
      ? [{ param: item.param, value: displayValue(item.param, values) ?? null, asked: item.asked ?? null }]
      : [],
  );
}

async function readQr(frame: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(frame);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, width, height)?.data ?? null;
}
