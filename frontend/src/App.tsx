import { isDue } from './domain/vaccines';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { DataDrawer } from './components/DataDrawer';
import { Header } from './components/Header';
import { Outcome } from './components/Outcome';
import { ScanFlow } from './components/ScanFlow';
import { Stage } from './components/Stage';
import { SourceReader, type ReaderSelection } from './components/SourceReader';
import { cx } from './components/ui';
import { isParamId } from './domain/params';
import { DICTS } from './i18n';
import { useStore } from './store';

export default function App() {
  const theme = useStore((s) => s.theme);
  const lang = useStore((s) => s.lang);
  // The results join once the engine has answered for the first time.
  const showResults = useStore((s) => !!s.response);
  const questionnaireComplete = useStore(({ answered, engine, response }) =>
    engine === 'loading'
      ? null
      : response !== null && !response.required_inputs.some(({ field }) => isParamId(field) && !answered[field]),
  );
  const activeParam = useStore((s) => s.activeParam);
  const due = useStore((s) => s.response?.results.filter(isDue).length ?? 0);
  const otherOverlayOpen = useStore((s) => s.dataOpen || s.scanDialog !== null);
  const [reader, setReader] = useState<ReaderSelection>();
  const dismissDisabled = !!reader || otherOverlayOpen;
  const [tab, setTab] = useState<'chat' | 'result'>('chat');
  const wasComplete = useRef(false);
  const t = DICTS[lang];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
  }, [theme, lang]);

  useEffect(() => {
    if (!showResults || activeParam) setTab('chat');
  }, [showResults, activeParam]);

  useEffect(() => {
    // Wait for the latest evaluation without treating a refresh as a new questionnaire.
    if (questionnaireComplete === null) return;
    if (questionnaireComplete && !wasComplete.current && !activeParam && window.matchMedia('(width < 64rem)').matches) {
      setTab('result');
    }
    wasComplete.current = questionnaireComplete;
  }, [questionnaireComplete, activeParam]);

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <Header />

      {/* Below the desktop breakpoint the two panels become tabs. */}
      {showResults && (
        <nav className="flex shrink-0 border-b border-line lg:hidden">
          {(['chat', 'result'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              onClick={() => setTab(k)}
              className={cx(
                'h-11 flex-1 text-[13px] font-semibold transition-colors',
                tab === k ? 'border-b-2 border-fg text-fg' : 'text-muted',
              )}
            >
              {k === 'chat' ? t.ui.patient : `${t.ui.vaccines}${due ? ` · ${due}` : ''}`}
            </button>
          ))}
        </nav>
      )}

      <main className="flex min-h-0 flex-1">
        <div className={cx('min-h-0 min-w-0 flex-1', tab === 'chat' ? 'flex' : 'hidden lg:flex')}>
          <Stage onOpenSources={setReader} dismissDisabled={dismissDisabled} />
        </div>
        <AnimatePresence>
          {showResults && (
            <motion.div
              key="results"
              initial={{ opacity: 0, x: 80 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 80 }}
              transition={{ type: 'spring', stiffness: 220, damping: 30 }}
              className={cx('min-h-0', tab === 'result' ? 'flex w-full lg:w-auto' : 'hidden lg:flex')}
            >
              <Outcome onOpenSources={setReader} dismissDisabled={dismissDisabled} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <DataDrawer />
      <ScanFlow />
      {reader && <SourceReader selection={reader} lang={lang} onClose={() => setReader(undefined)} />}
    </div>
  );
}
