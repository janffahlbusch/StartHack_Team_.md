import type { ConsultationRequest } from '../types';

/** Resolve a captured frame to a validated consultation. Null means the import service is unavailable. */
export async function importConsultationQr(_frame: Blob, _signal: AbortSignal): Promise<ConsultationRequest | null> {
  return null;
}

/** Return a QR image for a completed consultation. Null means the export service is unavailable. */
export async function createConsultationQr(_request: ConsultationRequest, _signal: AbortSignal): Promise<Blob | null> {
  return null;
}
