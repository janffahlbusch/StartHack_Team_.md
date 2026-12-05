import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { DICTS } from '../i18n';
import { useStore } from '../store';
import { Button, Icon, IconButton, cx } from './ui';

/** The input and verdict from the in-browser evaluator. */
export function DataDrawer() {
  const open = useStore((s) => s.dataOpen);
  const setOpen = useStore((s) => s.setDataOpen);
  const lang = useStore((s) => s.lang);
  const request = useStore((s) => s.request);
  const response = useStore((s) => s.response);
  const [tab, setTab] = useState<'request' | 'response'>('request');
  const [copied, setCopied] = useState(false);
  const t = DICTS[lang];
  const { sources: _sourceLookup, infoMessages: _infoMessages, ...result } = response ?? {};
  const data = tab === 'request' ? request : response && result;
  const json = data ? JSON.stringify(data, null, 2) : '';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard not available */
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          />
          <motion.aside
            role="dialog"
            aria-label={t.ui.data}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[560px] flex-col border-l border-line bg-bg"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 38 }}
          >
            <div className="flex h-16 shrink-0 items-center gap-2 border-b border-line px-5">
              <div className="flex rounded-full border border-line p-0.5">
                {(['request', 'response'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTab(k)}
                    className={cx(
                      'h-8 rounded-full px-4 text-[13px] font-semibold transition-colors',
                      tab === k ? 'bg-fg text-bg' : 'text-muted hover:text-fg',
                    )}
                  >
                    {t.ui[k]}
                  </button>
                ))}
              </div>
              <div className="flex-1" />
              <Button size="sm" onClick={copy} disabled={!json}>
                {copied ? <Icon.check width={13} height={13} /> : null}
                {copied ? t.ui.copied : t.ui.copy}
              </Button>
              <IconButton onClick={() => setOpen(false)} aria-label={t.ui.close}>
                <Icon.cross />
              </IconButton>
            </div>
            <p className="px-6 pt-4 text-[12px] text-muted">{tab === 'request' ? t.ui.requestHint : t.ui.responseHint}</p>
            <div className="scroll-quiet min-h-0 flex-1 overflow-auto px-6 py-4">
              {json ? (
                <pre className="font-mono text-[12.5px] leading-[1.7]">{highlight(json)}</pre>
              ) : (
                <p className="text-sm text-muted">{t.ui.noResponse}</p>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

/** Monochrome JSON: keys recede, values stand out, null fades. */
function highlight(json: string): ReactNode[] {
  return json.split('\n').map((line, i) => {
    const m = /^(\s*)("[^"]+")(: )(.*)$/.exec(line);
    if (!m) return <div key={i} className="text-fg">{value(line)}</div>;
    return (
      <div key={i}>
        {m[1]}
        <span className="text-muted">{m[2]}</span>
        <span className="text-faint">{m[3]}</span>
        {value(m[4])}
      </div>
    );
  });
}

function value(raw: string): ReactNode {
  const body = raw.replace(/,$/, '');
  const comma = raw.endsWith(',') ? <span className="text-faint">,</span> : null;
  if (/^\s*(null)$/.test(body)) return <><span className="text-faint">{body}</span>{comma}</>;
  if (/^\s*[\[\]{}]+$/.test(body) || body === '[]' || body === '{}') return <><span className="text-faint">{body}</span>{comma}</>;
  return <><span className="font-medium text-fg">{body}</span>{comma}</>;
}
