import { preloadBookletReader } from './api/bookletReader';
import { isDue } from './domain/vaccines';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { DataDrawer } from './components/DataDrawer';
import { Header } from './components/Header';
import { Home } from './components/Home';
import { ImportWarnings } from './components/ImportWarnings';
import { Outcome } from './components/Outcome';
import { ScanFlow } from './components/ScanFlow';
import { Stage } from './components/Stage';
import { SourceReader, type ReaderSelection } from './components/SourceReader';
import { cx } from './components/ui';
import { DICTS } from './i18n';
import { useStore } from './store';

export default function App() {
  const theme = useStore((s) => s.theme);
  const lang = useStore((s) => s.lang);
  const screen = useStore((s) => s.screen);
  // The results join once the engine has answered for the first time.
  const showResults = useStore((s) => !!s.response);
  const activeParam = useStore((s) => s.activeParam);
  const due = useStore((s) => s.response?.results.filter(isDue).length ?? 0);
  const otherOverlayOpen = useStore((s) => s.dataOpen || s.scanDialog !== null);
  const [reader, setReader] = useState<ReaderSelection>();
  const dismissDisabled = !!reader || otherOverlayOpen;
  const [tab, setTab] = useState<'chat' | 'result'>('chat');
  const t = DICTS[lang];

  useEffect(() => {
    preloadBookletReader();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
  }, [theme, lang]);

  useEffect(() => {
    if (!showResults || activeParam) setTab('chat');
  }, [showResults, activeParam]);

  useEffect(() => {
    setReader(undefined);
  }, [screen]);

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <Header />

      {/* Below the desktop breakpoint the two panels become tabs. */}
      {screen === 'questionnaire' && showResults && (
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

      {screen === 'results' && <ImportWarnings />}

      {screen === 'home' ? (
        <Home />
      ) : screen === 'results' ? (
        <main className="flex min-h-0 flex-1 justify-center">
          <Outcome recommendationsOnly onOpenSources={setReader} dismissDisabled={dismissDisabled} />
        </main>
      ) : (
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
      )}

      <DataDrawer />
      <ScanFlow />
      {reader && <SourceReader selection={reader} lang={lang} onClose={() => setReader(undefined)} />}
    </div>
  );
}
