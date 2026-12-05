import { motion } from 'motion/react';
import { useState, type ReactElement, type SVGProps } from 'react';
import { DICTS, forAudience } from '../i18n';
import { useStore } from '../store';
import { AUDIENCES } from '../types';
import { BRAND } from './Header';
import { QrScanner } from './QrScanner';
import { cx, Icon } from './ui';

export function Home() {
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const reset = useStore((s) => s.reset);
  const [scannerOpen, setScannerOpen] = useState(false);
  const t = DICTS[lang];

  return (
    <main className="scroll-quiet grid min-h-0 flex-1 overflow-y-auto px-5 pb-16 pt-8 sm:px-8">
      <div className="mx-auto my-auto w-full max-w-2xl">
        <div className="mb-8 flex flex-col items-center gap-6 text-center sm:mb-10">
          <h1 className="wordmark text-7xl sm:text-8xl">{BRAND}</h1>
          <AudienceToggle />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <ActionPanel
            icon={Icon.qr}
            title={t.ui.qr.importData}
            description={forAudience(t.ui.qr.importHint, audience)}
            onClick={() => setScannerOpen(true)}
          />
          <ActionPanel
            icon={Icon.plus}
            title={forAudience(t.ui.newPatient, audience)}
            description={forAudience(t.ui.qr.newPatientHint, audience)}
            onClick={reset}
          />
        </div>
      </div>
      {scannerOpen && <QrScanner onClose={() => setScannerOpen(false)} />}
    </main>
  );
}

/**
 * Pharmacist or patient: decides who the wording speaks to. Set once on the
 * home screen; a pharmacy keeps its device in pharmacist mode.
 */
function AudienceToggle() {
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const setAudience = useStore((s) => s.setAudience);
  const t = DICTS[lang];

  return (
    <div
      role="group"
      aria-label={t.ui.audience.label}
      className="flex items-center rounded-full border border-line p-0.5"
    >
      {AUDIENCES.map((a) => (
        <button
          key={a}
          type="button"
          onClick={() => setAudience(a)}
          aria-pressed={a === audience}
          className={cx(
            'relative h-8 rounded-full px-4 text-[13px] font-semibold transition-colors',
            a === audience ? 'text-bg' : 'text-muted hover:text-fg',
          )}
        >
          {a === audience && (
            <motion.span
              layoutId="audience"
              className="absolute inset-0 rounded-full bg-fg"
              transition={{ type: 'spring', stiffness: 500, damping: 38 }}
            />
          )}
          <span className="relative">{t.ui.audience[a]}</span>
        </button>
      ))}
    </div>
  );
}

function ActionPanel({ icon: Glyph, title, description, onClick }: {
  icon: (props: SVGProps<SVGSVGElement>) => ReactElement;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="group flex flex-col gap-5 rounded-3xl border border-line bg-surface p-5 text-left transition-colors hover:border-muted hover:bg-raised sm:min-h-44 sm:justify-between sm:p-6">
      <span className="flex w-full items-center justify-between">
        <span className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-bg">
          <Glyph width={21} height={21} />
        </span>
        <Icon.arrow className="text-muted transition-transform group-hover:translate-x-1 group-hover:text-fg motion-reduce:transition-none" />
      </span>
      <span>
        <span className="block text-xl font-semibold tracking-tight">{title}</span>
        <span className="mt-1 block text-sm text-muted">{description}</span>
      </span>
    </button>
  );
}
