import { create } from 'zustand';
import { evaluate } from './api/engine';
import { BASICS, RSV_LEVELS, RSV_LEVEL_FIELD, SCREENS, isParamId, isScreen, visitReasonFields, type ParamId, type ScreenId } from './domain/params';
import { TODAY } from '../../src/settings';
import { buildPayload, type StoredDose, type Values } from './domain/payload';
import { isDoseConfirmed } from './domain/scanReview';
import type { VaccineGroup } from './domain/vaccines';
import type { HandoffWarning } from '../../src/handoff';
import { AUDIENCES, LANGS, type Audience, type ConsultationRequest, type Dose, type EngineResponse, type Lang, type RequiredInput } from './types';

export type Theme = 'dark' | 'light';

export type StreamItem =
  | {
      id: string;
      type: 'entry';
      param: ParamId;
      /** Dose id for list parameters. */
      refId?: string;
      /** Present when the entry was asked for rather than volunteered. */
      asked?: 'basics' | 'engine';
      input?: RequiredInput;
    }
  | { id: string; type: 'scan'; doseIds: string[] };

export interface Preset {
  id: string;
  canton: string;
  date: string;
  steps: [ParamId, unknown][];
  scanned?: Dose[];
}

interface State {
  screen: 'home' | 'questionnaire' | 'results';
  lang: Lang;
  /** Who the wording speaks to. Chosen on the home screen, kept on the device. */
  audience: Audience;
  theme: Theme;
  values: Values;
  answered: Partial<Record<ParamId, true>>;
  doses: StoredDose[];
  stream: StreamItem[];
  request: ConsultationRequest;
  response: EngineResponse | null;
  engine: 'idle' | 'loading' | 'error';
  /** Parameter shown in the big card because the pharmacist chose to change it. */
  activeParam: ParamId | null;
  /**
   * The step after "vaccination record: yes": `ask` offers scan / manual entry,
   * `manual` is entering doses by hand, `done` moves on.
   */
  recordStage: 'ask' | 'manual' | 'done';
  /** Vaccine groups to emphasise in the results while a path edge is hovered or open. */
  highlight: VaccineGroup[];
  scanDialog: { kind: 'new' } | { kind: 'edit'; scanId: string } | null;

  commit: (param: ParamId, value: unknown) => void;
  removeItem: (itemId: string) => void;
  removeDose: (doseId: string) => void;
  /** Adds checked booklet doses; a confirmed page-1 birth date fills an empty birth date. */
  addScanned: (doses: Dose[], birthDate?: string | null) => void;
  updateScanned: (scanId: string, edits: (Dose & { id: string })[], additional: Dose[], removedIds: string[], birthDate: string | null) => void;
  reset: () => void;
  goHome: () => void;
  /** Set when the shown results come from a scanned QR made with other rules. Cleared by a new consultation. */
  importWarnings: HandoffWarning[];
  showImportedResults: (request: ConsultationRequest, response: EngineResponse, warnings?: HandoffWarning[]) => void;
  loadPreset: (preset: Preset) => void;
  setLang: (lang: Lang) => void;
  setAudience: (audience: Audience) => void;
  setTheme: (theme: Theme) => void;
  /** Open a parameter in the big card. */
  requestFocus: (param: ParamId) => void;
  setActiveParam: (param: ParamId | null) => void;
  setRecordStage: (stage: State['recordStage']) => void;
  setHighlight: (groups: VaccineGroup[]) => void;
  setScanDialog: (dialog: State['scanDialog']) => void;
  retry: () => void;
}

let counter = 0;
const uid = (prefix: string) => `${prefix}${++counter}`;

function stored<T>(key: string, valid: (x: string) => boolean, fallback: T): T {
  try {
    const x = localStorage.getItem(key);
    return x && valid(x) ? (x as T) : fallback;
  } catch {
    return fallback;
  }
}
function persist(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: not persisted */
  }
}

function browserLang(): Lang {
  const l = (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2) as Lang;
  return LANGS.includes(l) ? l : 'en';
}

/** A new consultation knows only the date; the canton is the first question. */
function freshValues(): Values {
  return {
    canton: null,
    consultation_date: TODAY,
  };
}

export function basicsMissing(answered: State['answered']): ParamId[] {
  return BASICS.filter((p) => !answered[p]);
}

/** Questions that are shown but not answered yet, in stream order. */
export function openQuestions(s: Pick<State, 'stream' | 'answered'>): Extract<StreamItem, { type: 'entry' }>[] {
  return s.stream.filter(
    (i): i is Extract<StreamItem, { type: 'entry' }> => i.type === 'entry' && !!i.asked && !i.refId && !s.answered[i.param],
  );
}

/** The value of a one-step screen: the options whose field is true. */
export function screenValue(screen: ScreenId, values: Values): string[] {
  return Object.entries(SCREENS[screen])
    .filter(([, field]) => values[field as ParamId] === true)
    .map(([option]) => option);
}

/** The value shown for a parameter, screens included. */
export function displayValue(param: ParamId, values: Values): unknown {
  return isScreen(param) ? screenValue(param, values) : values[param];
}

let evalSeq = 0;
let presetSeq = 0;

export const useStore = create<State>((set, get) => {
  const initialLang = stored<Lang>('clara.lang', (x) => LANGS.includes(x as Lang), browserLang());
  const initialValues = freshValues();

  function forgetFact(param: ParamId) {
    const { answered, values } = get();
    if (!answered[param]) return;
    const nextAnswered = { ...answered };
    delete nextAnswered[param];
    set({ answered: nextAnswered, values: { ...values, [param]: null } });
  }

  /** Add, keep or withdraw question entries so the stream matches what is still needed. */
  function syncQuestions() {
    const { answered, response } = get();
    const missing = basicsMissing(answered);
    const nextBasic = missing[0];
    const wanted = new Map<ParamId, { asked: 'basics' | 'engine'; input?: RequiredInput }>();
    if (nextBasic) wanted.set(nextBasic, { asked: 'basics' });
    else {
      for (const input of response?.required_inputs ?? []) {
        if (isParamId(input.field)) wanted.set(input.field, { asked: 'engine', input });
        else console.warn(`Rule engine asked for an unknown field: ${input.field}`);
      }
    }
    let stream = get().stream.filter(
      (i) => !(i.type === 'entry' && i.asked && !i.refId && !answered[i.param] && !wanted.has(i.param)),
    );
    for (const [param, w] of wanted) {
      if (answered[param]) continue;
      const existing = stream.find((i) => i.type === 'entry' && i.param === param && !i.refId);
      if (existing) {
        stream = stream.map((i) => (i === existing ? { ...existing, ...w } : i));
      } else {
        stream = [...stream, { id: uid('q'), type: 'entry', param, ...w }];
      }
    }
    // Open questions always sit at the bottom, next to the composer.
    const isOpen = (i: StreamItem) => i.type === 'entry' && !!i.asked && !i.refId && !answered[i.param];
    set({ stream: [...stream.filter((i) => !isOpen(i)), ...stream.filter(isOpen)] });
  }

  async function run() {
    const s = get();
    const request = buildPayload(s);
    set({ request });
    if (basicsMissing(s.answered).length > 0 ||
        (s.values.history_known === true && s.recordStage !== 'done')) {
      evalSeq++;
      set({ response: null, engine: 'idle' });
      syncQuestions();
      return;
    }
    const seq = ++evalSeq;
    set({ engine: 'loading' });
    syncQuestions();
    try {
      const response = await evaluate(request);
      if (seq !== evalSeq) return;
      set({ response, engine: 'idle' });
      syncQuestions();
    } catch (err) {
      if (seq !== evalSeq) return;
      console.error(err);
      set({ response: null, engine: 'error' });
      syncQuestions();
    }
  }

  function upsertEntry(stream: StreamItem[], param: ParamId): StreamItem[] {
    // The date is a setting of the consultation, shown in the header, not a step of the path.
    // The canton is asked first and so already has its entry.
    if (param === 'canton' || param === 'consultation_date') return stream;
    if (stream.some((i) => i.type === 'entry' && i.param === param && !i.refId)) return stream;
    return [...stream, { id: uid('e'), type: 'entry', param }];
  }

  function applyCommit(param: ParamId, value: unknown) {
    const s = get();
    const values = { ...s.values };
    const answered = { ...s.answered };
    let { doses } = s;
    let stream = s.stream;
    const fill = (field: ParamId, v: unknown) => {
      values[field] = v;
      answered[field] = true;
    };

    if (param === 'entries') {
      const dose: StoredDose = { ...(value as Dose), id: uid('d'), origin: 'manual' };
      doses = [...doses, dose];
      stream = [...stream, { id: uid('e'), type: 'entry', param, refId: dose.id }];
    } else if (isScreen(param)) {
      const picked = value as string[];
      for (const [option, field] of Object.entries(SCREENS[param])) fill(field as ParamId, picked.includes(option));
      answered[param] = true;
      stream = upsertEntry(stream, param);
      if (param === 'risk_groups') {
        if (values.rsv_risk !== true) {
          // No RSV risk: both levels are false and the follow-up is skipped.
          for (const level of RSV_LEVELS) fill(RSV_LEVEL_FIELD[level], false);
          fill('rsv_risk_level', null);
          stream = stream.filter((i) => !(i.type === 'entry' && i.param === 'rsv_risk_level' && !i.refId));
        } else if (!values.rsv_risk_level) {
          // RSV ticked: ask whether the risk is high or very high before the engine runs.
          delete answered.rsv_risk_level;
        }
      }
    } else {
      fill(param, value);
      if (param === 'rsv_risk_level') {
        for (const level of RSV_LEVELS) fill(RSV_LEVEL_FIELD[level], value === level);
      }
      if (param === 'visit_reason') {
        const f = visitReasonFields(value as string);
        fill('conditions.post_exposure', f.post_exposure);
        fill('conditions.work_or_travel', f.work_or_travel);
      }
      stream = upsertEntry(stream, param);
      if (param === 'canton') persist('clara.canton', value as string);
    }
    set({ values, answered, doses, stream });
  }

  function clearConsultation(screen: State['screen']) {
    presetSeq++;
    evalSeq++;
    const values = freshValues();
    set({
      screen,
      values,
      answered: {},
      doses: [],
      stream: [{ id: uid('q'), type: 'entry', param: BASICS[0], asked: 'basics' }],
      response: null,
      engine: 'idle',
      activeParam: null,
      recordStage: 'ask',
      highlight: [],
      scanDialog: null,
      importWarnings: [],
      request: buildPayload({ lang: get().lang, values, doses: [] }),
    });
  }

  return {
    screen: 'home',
    importWarnings: [],
    lang: initialLang,
    audience: stored<Audience>('clara.audience', (x) => AUDIENCES.includes(x as Audience), 'pharmacist'),
    theme: stored<Theme>('clara.theme', (x) => x === 'dark' || x === 'light', 'light'),
    values: initialValues,
    answered: {},
    doses: [],
    stream: [{ id: uid('q'), type: 'entry', param: BASICS[0], asked: 'basics' }],
    request: buildPayload({ lang: initialLang, values: initialValues, doses: [] }),
    response: null,
    engine: 'idle',
    activeParam: null,
    recordStage: 'ask',
    highlight: [],
    scanDialog: null,

    commit(param, value) {
      if (get().activeParam === param) set({ activeParam: null });
      const oldCanton = get().values.canton;
      applyCommit(param, value);
      if (param === 'history_known' && value === true && get().doses.length === 0) set({ recordStage: 'ask' });
      if (param === 'entries' && (value as Dose).vaccine === 'tbe') forgetFact('conditions.tbe_series_verified');
      if (param === 'canton' && oldCanton !== value) forgetFact('conditions.healthy_for_pharmacy');
      void run();
    },

    removeItem(itemId) {
      const s = get();
      const item = s.stream.find((i) => i.id === itemId);
      if (!item) return;
      const removed = item.type === 'scan' ? item.doseIds : [item.refId];
      if (s.doses.some((dose) => dose.vaccine === 'tbe' && removed.includes(dose.id))) {
        forgetFact('conditions.tbe_series_verified');
      }
      if (item.type === 'scan') {
        set({
          doses: s.doses.filter((d) => !item.doseIds.includes(d.id)),
          stream: s.stream.filter((i) => i.id !== itemId),
        });
      } else if (item.type === 'entry' && item.refId) {
        set({
          doses: s.doses.filter((d) => d.id !== item.refId),
          stream: s.stream.filter((i) => i.id !== itemId),
        });
      }
      void run();
    },

    removeDose(doseId) {
      const s = get();
      if (s.doses.some((dose) => dose.id === doseId && dose.vaccine === 'tbe')) {
        forgetFact('conditions.tbe_series_verified');
      }
      set({
        doses: s.doses.filter((d) => d.id !== doseId),
        stream: s.stream
          .map((i) => (i.type === 'scan' ? { ...i, doseIds: i.doseIds.filter((id) => id !== doseId) } : i))
          .filter((i) => !(i.type === 'scan' && i.doseIds.length === 0) && !(i.type === 'entry' && i.refId === doseId)),
      });
      void run();
    },

    addScanned(scanned, birthDate) {
      const s = get();
      if (scanned.length === 0) {
        set({ scanDialog: null });
        if (birthDate && !s.values.birth_date) applyCommit('birth_date', birthDate);
        void run();
        return;
      }
      if (scanned.some((dose) => dose.vaccine === 'tbe')) forgetFact('conditions.tbe_series_verified');
      const added: StoredDose[] = scanned.map((d) => ({ ...d, id: uid('d'), origin: 'scan' }));
      set({
        doses: [...s.doses, ...added],
        scanDialog: null,
        recordStage: 'done',
      });
      if (s.values.history_known !== true) applyCommit('history_known', true);
      if (birthDate && !s.values.birth_date) applyCommit('birth_date', birthDate);
      set({
        stream: [
          ...get().stream,
          { id: uid('s'), type: 'scan', doseIds: added.map((d) => d.id) },
        ],
      });
      void run();
    },

    updateScanned(scanId, edits, additional, removedIds, birthDate) {
      const s = get();
      const scan = s.stream.find((item) => item.id === scanId);
      if (s.scanDialog?.kind !== 'edit' || s.scanDialog.scanId !== scanId || scan?.type !== 'scan') return;

      const updates = new Map(edits.map((dose) => [dose.id, dose]));
      const removed = new Set(removedIds.filter((id) => scan.doseIds.includes(id)));
      let tbeChanged = s.doses.some((dose) => removed.has(dose.id) && dose.vaccine === 'tbe');
      const doses = s.doses.filter((dose) => !removed.has(dose.id)).map((dose) => {
        const edit = scan.doseIds.includes(dose.id) ? updates.get(dose.id) : undefined;
        if (!edit) return dose;
        if ((dose.vaccine === 'tbe' || edit.vaccine === 'tbe') &&
            (dose.vaccine !== edit.vaccine || dose.date !== edit.date || dose.date_precision !== edit.date_precision ||
             dose.product !== edit.product || isDoseConfirmed(dose) !== isDoseConfirmed(edit))) {
          tbeChanged = true;
        }
        return { ...dose, ...edit };
      });
      const added: StoredDose[] = additional.map((dose) => ({ ...dose, id: uid('d'), origin: 'scan' }));
      const doseIds = [...scan.doseIds.filter((id) => !removed.has(id)), ...added.map((dose) => dose.id)];
      set({
        doses: [...doses, ...added],
        stream: doseIds.length
          ? s.stream.map((item) => item === scan ? { ...scan, doseIds } : item)
          : s.stream.filter((item) => item !== scan),
        scanDialog: null,
      });
      if (tbeChanged || added.some((dose) => dose.vaccine === 'tbe')) forgetFact('conditions.tbe_series_verified');
      if (birthDate !== (s.values.birth_date ?? null)) {
        if (birthDate) applyCommit('birth_date', birthDate);
        else forgetFact('birth_date');
      }
      void run();
    },

    reset() {
      clearConsultation('questionnaire');
    },

    goHome() {
      clearConsultation('home');
    },

    showImportedResults(request, response, warnings = []) {
      set({ screen: 'results', request, response, importWarnings: warnings });
    },

    loadPreset(preset) {
      get().reset();
      const seq = presetSeq;
      set({
        values: { ...get().values, canton: preset.canton, consultation_date: preset.date },
        answered: { ...get().answered, canton: true },
      });
      void run();
      const actions: (() => void)[] = [];
      for (const [param, value] of preset.steps) {
        actions.push(() => get().commit(param, value));
        if (param === 'history_known' && preset.scanned) {
          const scanned = preset.scanned;
          actions.push(() => get().addScanned(scanned));
        }
      }
      if (!preset.scanned && preset.steps.some(([param, value]) => param === 'history_known' && value === true)) {
        actions.push(() => get().setRecordStage('done'));
      }
      actions.forEach((action, i) =>
        setTimeout(() => {
          if (seq === presetSeq) action();
        }, 260 * (i + 1)),
      );
    },

    setLang(lang) {
      persist('clara.lang', lang);
      set({ lang });
      if (get().screen === 'questionnaire') void run();
    },

    setAudience(audience) {
      persist('clara.audience', audience);
      set({ audience });
    },

    setTheme(theme) {
      persist('clara.theme', theme);
      set({ theme });
    },

    requestFocus(param) {
      set({ activeParam: param });
    },
    setActiveParam: (activeParam) => set({ activeParam }),
    setRecordStage(recordStage) {
      set({ recordStage });
      if (recordStage === 'done' && get().doses.length === 0) applyCommit('history_known', false);
      void run();
    },
    setHighlight: (highlight) => set({ highlight }),
    setScanDialog: (scanDialog) => set({ scanDialog }),
    retry: () => void run(),
  };
});
