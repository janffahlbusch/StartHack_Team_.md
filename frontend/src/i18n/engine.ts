import type { Text } from '../../../src/engine/types';
import type { Lang } from '../types';
import { fmt, formatDate } from './index';

const en = {
  followUp: 'This answer can change the assessment for {n} vaccine(s).',
  booster_due: 'Booster due',
  catch_up_needed: 'Catch-up needed',
  information_missing: 'Record missing',
  not_confirmed: 'Permission needs verification',
  doctor: 'Doctor needed',
  review: 'Review the vaccine type and exact date for these entries.',
  calculation: 'Show calculation',
  checks: 'Checks before vaccination',
  warnings: 'Points to verify',
  asOf: 'Rules effective {date}',
  noInfection: 'No known infection',
  sameVisit: 'Same visit',
  sameVisitAllowed: 'These vaccinations can be given at the same visit.',
  sameVisitUnknown: 'Resolve the individual vaccine checks before assessing a joint visit.',
  checkSource: 'Check the cited source before proceeding.',
  unresolved: 'The rule engine could not resolve this case.',
  earliest: 'Earliest date',
  dueSince: 'Due since {due_since}.',
  until: 'Next dose on {next}.',
  step: 'Rule calculation',
};

export const ENGINE_COPY: Record<Lang, typeof en> = {
  en,
  it: {
    followUp: 'Questa risposta può cambiare la valutazione per {n} vaccini.',
    booster_due: 'Richiamo da fare',
    catch_up_needed: 'Recupero',
    information_missing: 'Libretto mancante',
    not_confirmed: 'Autorizzazione da verificare',
    doctor: 'Serve un parere medico',
    review: 'Verificare il tipo di vaccino e la data esatta di queste voci.',
    calculation: 'Mostra il calcolo',
    checks: 'Controlli prima della vaccinazione',
    warnings: 'Punti da verificare',
    asOf: 'Regole valide dal {date}',
    noInfection: 'Nessuna infezione nota',
    sameVisit: 'Stesso appuntamento',
    sameVisitAllowed: 'Questi vaccini possono essere somministrati nello stesso appuntamento.',
    sameVisitUnknown: 'Chiarire i punti ancora aperti per ciascun vaccino prima di valutare un appuntamento comune.',
    checkSource: 'Consultare la fonte citata prima di procedere.',
    unresolved: 'Le regole non consentono di risolvere questo caso.',
    earliest: 'Prima data possibile',
    dueSince: 'Da fare dal {due_since}.',
    until: 'Prossima dose il {next}.',
    step: 'Passaggio del calcolo',
  },
  de: {
    followUp: 'Diese Antwort kann die Beurteilung für {n} Impfung(en) ändern.',
    booster_due: 'Auffrischung fällig',
    catch_up_needed: 'Nachholen',
    information_missing: 'Impfnachweis fehlt',
    not_confirmed: 'Berechtigung prüfen',
    doctor: 'Ärztliche Abklärung nötig',
    review: 'Impfstofftyp und genaues Datum dieser Einträge prüfen.',
    calculation: 'Berechnung anzeigen',
    checks: 'Vor der Impfung prüfen',
    warnings: 'Offene Punkte',
    asOf: 'Regeln gültig ab {date}',
    noInfection: 'Keine bekannte Infektion',
    sameVisit: 'Gleicher Termin',
    sameVisitAllowed: 'Diese Impfungen können beim gleichen Termin gegeben werden.',
    sameVisitUnknown: 'Für einen gemeinsamen Termin zuerst die offenen Punkte der einzelnen Impfungen klären.',
    checkSource: 'Vor dem weiteren Vorgehen die angegebene Quelle prüfen.',
    unresolved: 'Das Regelwerk kann diesen Fall nicht abschliessend beurteilen.',
    earliest: 'Frühestes Datum',
    dueSince: 'Fällig seit {due_since}.',
    until: 'Nächste Dosis am {next}.',
    step: 'Berechnungsschritt',
  },
  fr: {
    followUp: 'Cette réponse peut modifier l’évaluation de {n} vaccin(s).',
    booster_due: 'Rappel à faire',
    catch_up_needed: 'Rattrapage',
    information_missing: 'Carnet manquant',
    not_confirmed: 'Autorisation à vérifier',
    doctor: 'Avis médical requis',
    review: 'Vérifier le type de vaccin et la date exacte de ces entrées.',
    calculation: 'Afficher le calcul',
    checks: 'À vérifier avant la vaccination',
    warnings: 'Points à vérifier',
    asOf: 'Règles en vigueur dès le {date}',
    noInfection: 'Aucune infection connue',
    sameVisit: 'Même rendez-vous',
    sameVisitAllowed: 'Ces vaccins peuvent être administrés lors du même rendez-vous.',
    sameVisitUnknown: 'Clarifier les points en suspens pour chaque vaccin avant d’évaluer un rendez-vous commun.',
    checkSource: 'Consulter la source citée avant de poursuivre.',
    unresolved: 'Les règles ne permettent pas de trancher ce cas.',
    earliest: 'Date au plus tôt',
    dueSince: 'À faire depuis le {due_since}.',
    until: 'Prochaine dose le {next}.',
    step: 'Étape du calcul',
  },
};

// The engine deliberately returns language-neutral keys. Keep source quotations
// verbatim and translate the calculation and consultation wording here.
const messages: Record<string, [string, string, string, string?]> = {
  'calc.age': ['Age on {today} (born {birth_date}): {age}', 'Alter am {today} (geboren am {birth_date}): {age}', 'Âge au {today} (né·e le {birth_date}) : {age}'],
  'calc.age_at_dose': ['Age at dose on {date}: {age}', 'Alter bei der Dosis am {date}: {age}', 'Âge à la dose du {date} : {age}'],
  'calc.age_given': ['Age entered: {age}', 'Eingegebenes Alter: {age}', 'Âge saisi : {age}'],
  'calc.count_doses': ['Documented doses: {count}', 'Dokumentierte Dosen: {count}', 'Doses documentées : {count}'],
  'calc.compare_today': ['Compare {date} with consultation date {today}', '{date} mit dem Beratungsdatum {today} vergleichen', 'Comparer le {date} à la date de consultation du {today}'],
  'calc.add_years': ['{from} + {years} year(s) = {result}', '{from} + {years} Jahr(e) = {result}', '{from} + {years} an(s) = {result}'],
  'calc.add_months': ['{from} + {months} month(s) = {result}', '{from} + {months} Monat(e) = {result}', '{from} + {months} mois = {result}'],
  'calc.add_weeks': ['{from} + {weeks} week(s) = {result}', '{from} + {weeks} Woche(n) = {result}', '{from} + {weeks} semaine(s) = {result}'],
  'calc.tbe.basic_series_complete': ['Verified primary series: {doses}', 'Geprüfte Grundimmunisierung: {doses}', 'Primovaccination vérifiée : {doses}'],
  'calc.dt.basic_required': ['First dose at age {age_at_first_dose} ({first_dose}). Doses recorded: {received} of {required}.', 'Erste Dosis im Alter von {age_at_first_dose} ({first_dose}). Dokumentierte Dosen: {received} von {required}.', 'Première dose à {age_at_first_dose} ans ({first_dose}). Doses documentées : {received} sur {required}.'],
  'calc.dt.booster_at_age': ['Booster at age {age}: {result}', 'Auffrischung im Alter von {age}: {result}', 'Rappel à {age} ans : {result}'],
  'calc.flu_season': ['Season starts on {season_start}', 'Saisonbeginn am {season_start}', 'Début de la saison le {season_start}'],
  'check.invalid_input': ['Check the consultation details and recorded doses.', 'Angaben zur Beratung und dokumentierte Dosen prüfen.', 'Vérifier les données de consultation et les doses documentées.'],
  'check.duplicate_doses': ['Several doses are recorded on the same day.', 'Mehrere Dosen sind am selben Tag dokumentiert.', 'Plusieurs doses sont documentées le même jour.'],
  'check.entry_date_impossible': ['A dose falls outside the patient’s lifetime or after the consultation date.', 'Ein Impfdatum liegt vor der Geburt oder nach dem Beratungsdatum.', 'Une dose est datée avant la naissance ou après la consultation.'],
  'check.tbe_product_schedule': ['Verify the primary series against the documented product schedule.', 'Grundimmunisierung anhand des Schemas für den dokumentierten Impfstoff prüfen.', 'Vérifier la primovaccination selon le schéma du vaccin documenté.'],
  'check.pre_vaccination_questionnaire': ['Complete the pre-vaccination questionnaire.', 'Fragebogen vor der Impfung ausfüllen.', 'Remplir le questionnaire avant la vaccination.'],
  'check.zoster_active_episode_healed': ['Confirm any active shingles episode has healed.', 'Prüfen, ob eine aktuelle Gürtelrose abgeheilt ist.', 'Vérifier que tout épisode de zona en cours est guéri.'],
  'pharmacy.dt_formulation_review': ['Verify cantonal permission for plain dT separately.', 'Kantonale Berechtigung für dT ohne Pertussis separat prüfen.', 'Vérifier séparément l’autorisation cantonale du dT sans coqueluche.'],
  'doctor.unknown_status_no_record': ['Vaccination status is unknown without a record.', 'Ohne Impfnachweis ist der Impfstatus unbekannt.', 'Sans carnet, le statut vaccinal est inconnu.'],
  'doctor.pregnant': ['Pregnancy requires medical review.', 'Bei Schwangerschaft ist eine ärztliche Abklärung nötig.', 'La grossesse nécessite un avis médical.'],
  'doctor.immunodeficient': ['Immunodeficiency requires medical review.', 'Bei Immundefizienz ist eine ärztliche Abklärung nötig.', 'Une immunodéficience nécessite un avis médical.'],
  'doctor.dt_basic_catch_up': ['The primary series requires medical review.', 'Die Grundimmunisierung erfordert eine ärztliche Abklärung.', 'La primovaccination nécessite un avis médical.'],
  'doctor.under_16': ['The person is under 16.', 'Die Person ist unter 16 Jahre alt.', 'La personne a moins de 16 ans.'],
  'doctor.post_exposure': ['Post-exposure vaccination requires medical review.', 'Eine Impfung nach Exposition erfordert eine ärztliche Abklärung.', 'Une vaccination après exposition nécessite un avis médical.'],
  'doctor.contraindication': ['Check the reported contraindication or allergy.', 'Die gemeldete Kontraindikation oder Allergie abklären.', 'Vérifier la contre-indication ou l’allergie signalée.'],
  'doctor.canton_excludes_autoimmune': ['The canton restricts pharmacy vaccination in this case.', 'Der Kanton schränkt die Impfung in der Apotheke in diesem Fall ein.', 'Le canton limite la vaccination en pharmacie dans ce cas.'],
  'doctor.canton_healthy_only': ['The canton’s health criteria for pharmacy vaccination are not met.', 'Die gesundheitlichen Kriterien des Kantons für die Impfung in der Apotheke sind nicht erfüllt.', 'Les critères de santé du canton pour la vaccination en pharmacie ne sont pas remplis.'],
  'ins.work_or_travel': ['The indication is work or travel.', 'Die Impfung ist beruflich oder für eine Reise angezeigt.', 'Le motif est professionnel ou lié à un voyage.'],
  'ins.rules_not_yet_effective': ['The insurance rules take effect on {as_of}.', 'Die Regeln zur Kostenübernahme gelten ab {as_of}.', 'Les règles de remboursement entrent en vigueur le {as_of}.'],
  'tbe.no_exposure': ['No exposure in a TBE risk area was reported.', 'Es wurde keine Exposition in einem FSME-Risikogebiet angegeben.', 'Aucune exposition en zone à risque de FSME n’a été signalée.'],
  'tbe.start_series': ['No TBE dose documented.', 'Keine FSME-Dosis dokumentiert.', 'Aucune dose contre la FSME documentée.'],
  'dt.basic_incomplete': ['Primary series: {received} of {required} doses documented.', 'Grundimmunisierung: {received} von {required} Dosen dokumentiert.', 'Primovaccination : {received} doses documentées sur {required}.'],
  'herpes_zoster.not_yet_recommended': ['Age-based recommendation starts at {age_from}.', 'Die altersbasierte Empfehlung gilt ab {age_from} Jahren.', 'La recommandation liée à l’âge commence à {age_from} ans.'],
  'warn.one_injection_dtpa': ['If dT and pertussis are both due, check whether one combined dose covers both.', 'Wenn dT und Pertussis fällig sind, prüfen, ob eine kombinierte Dosis beide abdeckt.', 'Si le dT et la coqueluche sont tous deux à faire, vérifier si une dose combinée couvre les deux.'],
  'warn.no_ipv_combination_in_canton': [
    '{canton}: Pharmacies may not administer dTpa combined with polio (dTpa-IPV).',
    '{canton}: Apotheken dürfen dTpa in Kombination mit Polio (dTpa-IPV) nicht verabreichen.',
    '{canton} : les pharmacies ne peuvent pas administrer le dTpa combiné à la poliomyélite (dTpa-IPV).',
    '{canton}: le farmacie non possono somministrare il dTpa combinato con la poliomielite (dTpa-IPV).',
  ],
  'warn.ipv_formulation_review': [
    '{canton}: If considering dTpa combined with polio (dTpa-IPV), verify whether the pharmacy may administer it.',
    '{canton}: Falls dTpa in Kombination mit Polio (dTpa-IPV) infrage kommt, prüfen, ob die Apotheke es verabreichen darf.',
    '{canton} : si le dTpa combiné à la poliomyélite (dTpa-IPV) est envisagé, vérifier si la pharmacie peut l’administrer.',
    '{canton}: se si considera il dTpa combinato con la poliomielite (dTpa-IPV), verificare se la farmacia può somministrarlo.',
  ],
  'warn.canton_single_source': ['Cantonal permission is based on a single source.', 'Die kantonale Berechtigung stützt sich auf eine einzige Quelle.', 'L’autorisation cantonale repose sur une seule source.'],
  'warn.canton_outdated_source': ['Verify the older cantonal source.', 'Die ältere kantonale Quelle überprüfen.', 'Vérifier la source cantonale ancienne.'],
};

export function formatRuleText(text: Text, lang: Lang, fallback: string): string {
  const copy = ENGINE_COPY[lang];
  const index = lang === 'de' ? 1 : lang === 'fr' ? 2 : lang === 'it' ? 3 : 0;
  const message = messages[text.key];
  const template = message?.[index] ?? message?.[0]
    ?? (text.params?.due_since ? copy.dueSince : text.params?.next ? copy.until : fallback);
  const format = (value: string | number) =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : value;
  const params = Object.fromEntries(Object.entries(text.params ?? {}).map(([key, value]) => [
    key, Array.isArray(value) ? value.map(format).join(', ') : format(value),
  ]));
  return fmt(template, params);
}

// The engine uses up_to_date for both a current record and no indication.
const notIndicated = new Set([
  'influenza.not_recommended_may_consider', 'covid_19.not_recommended',
  'tbe.no_exposure', 'tbe.too_young', 'herpes_zoster.not_yet_recommended',
  'pertussis.at_25', 'pertussis.not_recommended_from_26', 'pneumococcal.not_recommended',
  'men_acwy.not_recommended_from_20', 'men_b.not_recommended_from_20', 'rsv.not_recommended',
]);

export const isNotIndicated = (reason: Text) => notIndicated.has(reason.key);
