import type { Lang } from '../types';

const en = {
  sourceFor: 'Source for {detail}',
  noTimingPassage: 'The date comes from the consultation calculation. No exact timing passage is linked.',
  timing: 'Dose timing',
  review: 'Needs review',
  followUp: 'Question to resolve',
  doseUsed: 'Dose used in the calculation',
  infectionUsed: 'Confirmed infection',
  eligibleFrom: 'Eligible from',
  interval: '{n} {unit}',
  units: { years: ['year', 'years'], months: ['month', 'months'], weeks: ['week', 'weeks'] },
};

export const VACCINE_DETAIL_COPY: Record<Lang, typeof en> = {
  en,
  de: {
    sourceFor: 'Quelle für {detail}',
    noTimingPassage: 'Das Datum stammt aus der Berechnung für diese Beratung. Es ist keine genaue Textstelle zum Zeitpunkt verknüpft.',
    timing: 'Impfzeitpunkt',
    review: 'Abklärung nötig',
    followUp: 'Offene Frage',
    doseUsed: 'Impfdosis für die Berechnung',
    infectionUsed: 'Bestätigte Infektion',
    eligibleFrom: 'Frühestens ab',
    interval: '{n} {unit}',
    units: { years: ['Jahr', 'Jahre'], months: ['Monat', 'Monate'], weeks: ['Woche', 'Wochen'] },
  },
  fr: {
    sourceFor: 'Source pour {detail}',
    noTimingPassage: 'La date vient du calcul effectué pour cette consultation. Aucun passage précis sur le délai n’est associé.',
    timing: 'Calendrier des doses',
    review: 'À vérifier',
    followUp: 'Question en suspens',
    doseUsed: 'Dose utilisée dans le calcul',
    infectionUsed: 'Infection confirmée',
    eligibleFrom: 'À partir du',
    interval: '{n} {unit}',
    units: { years: ['an', 'ans'], months: ['mois', 'mois'], weeks: ['semaine', 'semaines'] },
  },
  it: {
    sourceFor: 'Fonte per {detail}',
    noTimingPassage: 'La data deriva dal calcolo per questa consultazione. Non è associato alcun passaggio preciso sull’intervallo.',
    timing: 'Tempistica della dose',
    review: 'Da verificare',
    followUp: 'Domanda aperta',
    doseUsed: 'Dose utilizzata nel calcolo',
    infectionUsed: 'Infezione confermata',
    eligibleFrom: 'A partire dal',
    interval: '{n} {unit}',
    units: { years: ['anno', 'anni'], months: ['mese', 'mesi'], weeks: ['settimana', 'settimane'] },
  },
};
