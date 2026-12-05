import { preloadBookletReader } from './api/bookletReader';
import { openConsultationQr, takeHandoffFromUrl } from './api/consultationQr';
import { isDue } from './domain/vaccines';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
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
  const scanDialogOpen = useStore((s) => s.scanDialog !== null);
  const [reader, setReader] = useState<ReaderSelection>();
  const dismissDisabled = !!reader || scanDialogOpen;
  const [tab, setTab] = useState<'chat' | 'result'>('chat');
  const [link, setLink] = useState<'idle' | 'opening' | 'failed'>('idle');
  const t = DICTS[lang];

  // A phone camera opens the consultation QR as a link to this app (`#h=<token>`): import it.
  useEffect(() => {
    function openLink() {
      const text = takeHandoffFromUrl();
      if (!text) return;
      setLink('opening');
      const { lang, showImportedResults } = useStore.getState();
      openConsultationQr(text, lang, new AbortController().signal)
        .then((opened) => {
          if (opened) showImportedResults(opened.request, opened.response, opened.warnings, opened.history);
          setLink('idle');
        })
        .catch((error: unknown) => {
          console.warn('Consultation link could not be opened', error);
          setLink('failed');
        });
    }
    openLink();
    window.addEventListener('hashchange', openLink);
    return () => window.removeEventListener('hashchange', openLink);
  }, []);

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

      {link !== 'idle' && (
        <div role="status" className="flex shrink-0 items-center justify-center gap-3 border-b border-line bg-surface px-5 py-2.5 text-center text-[13px] text-muted">
          <p>{link === 'opening' ? t.ui.qr.openingLink : t.ui.qr.linkFailed}</p>
          {link === 'failed' && (
            <button type="button" onClick={() => setLink('idle')} className="font-semibold text-fg underline">
              {t.ui.close}
            </button>
          )}
        </div>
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

      <ScanFlow />
      {reader && <SourceReader selection={reader} lang={lang} onClose={() => setReader(undefined)} />}
    </div>
  );
}
