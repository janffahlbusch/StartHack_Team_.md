import { DICTS, fmt } from '../i18n';
import { useStore } from '../store';

/** One line above imported results when the QR was made with other rules: the results were recalculated. */
export function ImportWarnings() {
  const warnings = useStore((s) => s.importWarnings);
  const t = DICTS[useStore((s) => s.lang)].ui.qr;
  if (!warnings.length) return null;
  return (
    <div role="status" className="shrink-0 border-b border-line bg-surface px-5 py-2.5 text-center text-[13px] text-muted">
      {warnings.map((w) => (
        <p key={w.code}>
          {w.code === 'rules_version_changed' && fmt(t.rulesVersionChanged, { from: w.from, to: w.to })}
          {w.code === 'rulebook_changed' && fmt(t.rulebookChanged, { version: w.version })}
          {w.code === 'engine_version_changed' && fmt(t.engineVersionChanged, { from: w.from, to: w.to })}
          {w.code === 'rules_version_unverified' && fmt(t.rulesVersionUnverified, { from: w.from })}
        </p>
      ))}
    </div>
  );
}
