import { motion, useReducedMotion } from 'motion/react';
import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DICTS } from '../i18n';
import { VACCINE_DETAIL_COPY } from '../i18n/vaccineDetails';
import type { Lang } from '../types';
import { ConsultationQr } from './ConsultationQr';
import { usePatientHandout } from './PatientHandout';
import { Button, Icon, IconButton } from './ui';

/**
 * The consultation QR code, large, in a bottom sheet (a centred dialog on
 * desktop). The wording stays neutral: the same code goes from the person to
 * the pharmacy or the other way round.
 */
export function TransferSheet({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reducedMotion = useReducedMotion();
  const handout = usePatientHandout();
  const copy = VACCINE_DETAIL_COPY[lang];
  const t = DICTS[lang];
  const desktop = window.matchMedia('(min-width: 64rem)').matches;
  const slide = !desktop && !reducedMotion;
  const hidden = { opacity: slide ? 1 : 0, y: slide ? '100%' : 0 };

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <motion.dialog
      ref={dialog}
      aria-labelledby={titleId}
      initial={hidden}
      animate={{ opacity: 1, y: 0 }}
      exit={hidden}
      transition={{ duration: reducedMotion ? 0 : slide ? 0.28 : 0.15, ease: [0.22, 1, 0.36, 1] }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-[28px] bg-bg p-0 text-fg backdrop:bg-black/50 lg:inset-0 lg:m-auto lg:w-[26rem] lg:rounded-3xl lg:border lg:border-line"
    >
      <div className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
        <div aria-hidden className="mx-auto h-1.5 w-9 rounded-full bg-raised lg:hidden" />
        <div className="mt-2 flex justify-end">
          <IconButton onClick={onClose} aria-label={t.ui.close} className="size-10 bg-surface">
            <Icon.cross />
          </IconButton>
        </div>
        <h2 id={titleId} className="text-2xl font-semibold tracking-tight">{copy.transfer}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{copy.transferHint}</p>
        <div className="mt-5 flex justify-center">
          <ConsultationQr large />
        </div>
        <div className="mt-6 flex gap-2">
          <Button onClick={handout.download} disabled={!handout.ready || handout.busy} aria-busy={handout.busy} className="h-12 flex-1 rounded-2xl">
            <Icon.download />
            PDF
          </Button>
          <Button variant="solid" onClick={onClose} className="h-12 flex-1 rounded-2xl">
            {copy.done}
          </Button>
        </div>
      </div>
    </motion.dialog>,
    document.body,
  );
}
