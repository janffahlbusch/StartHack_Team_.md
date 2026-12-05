import { useState, type ReactElement, type SVGProps } from 'react';
import { DICTS } from '../i18n';
import { useStore } from '../store';
import { BRAND } from './Header';
import { QrScanner } from './QrScanner';
import { Icon } from './ui';

export function Home() {
  const lang = useStore((s) => s.lang);
  const reset = useStore((s) => s.reset);
  const [scannerOpen, setScannerOpen] = useState(false);
  const t = DICTS[lang];

  return (
    <main className="scroll-quiet grid min-h-0 flex-1 overflow-y-auto px-5 pb-16 pt-8 sm:px-8">
      <div className="mx-auto my-auto w-full max-w-2xl">
        <div className="mb-10 flex flex-col items-center gap-4 text-center sm:mb-12">
          <h1 className="wordmark text-7xl sm:text-8xl">{BRAND}</h1>
          <p className="text-sm text-muted">{t.ui.fictionalOnly}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <ActionPanel
            icon={Icon.qr}
            title={t.ui.qr.importData}
            description={t.ui.qr.importHint}
            onClick={() => setScannerOpen(true)}
          />
          <ActionPanel
            icon={Icon.plus}
            title={t.ui.newPatient}
            description={t.ui.qr.newPatientHint}
            onClick={reset}
          />
        </div>
      </div>
      {scannerOpen && <QrScanner onClose={() => setScannerOpen(false)} />}
    </main>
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
