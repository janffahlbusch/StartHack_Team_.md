import type { Lang } from '../types';

// Patient-facing copy for the explainer. Plain language, neutral,
// no brand names, no diagnosis. Facts come from the engine result and rules/vaccine_info.

export const PATIENT_COPY = {
  en: {
    why: 'Why it is recommended for you',
    status: 'Your status',
    basedOn: 'Based on',
    age: 'Age {n}',
    sideEffects: 'Possible side effects',
    common: 'Common, usually mild',
    rare: 'Rare',
    sideEffectsSource: 'Source: {publisher}, “{section}”, as of {date}',
    ruleSource: 'Rule: {document}, {section}',
    translated: 'Translated from the German source text.',
    decision: 'Your pharmacist makes the final decision with you. If you feel unwell after the vaccination, contact your pharmacy or doctor.',
  },
  de: {
    why: 'Warum die Impfung für Sie empfohlen ist',
    status: 'Ihr Impfstatus',
    basedOn: 'Grundlage',
    age: 'Alter {n}',
    sideEffects: 'Mögliche Nebenwirkungen',
    common: 'Häufig, meist leicht',
    rare: 'Selten',
    sideEffectsSource: 'Quelle: {publisher}, «{section}», Stand {date}',
    ruleSource: 'Regel: {document}, {section}',
    translated: 'Aus dem deutschen Quelltext übersetzt.',
    decision: 'Die Apothekerin oder der Apotheker entscheidet gemeinsam mit Ihnen. Wenn Sie sich nach der Impfung unwohl fühlen, wenden Sie sich an Ihre Apotheke oder Ihre Ärztin bzw. Ihren Arzt.',
  },
  fr: {
    why: 'Pourquoi ce vaccin vous est recommandé',
    status: 'Votre statut vaccinal',
    basedOn: 'Sur la base de',
    age: '{n} ans',
    sideEffects: 'Effets secondaires possibles',
    common: 'Fréquents, généralement légers',
    rare: 'Rares',
    sideEffectsSource: 'Source : {publisher}, « {section} », état au {date}',
    ruleSource: 'Règle : {document}, {section}',
    translated: 'Traduit du texte source allemand.',
    decision: 'Votre pharmacien·ne prend la décision finale avec vous. Si vous ne vous sentez pas bien après la vaccination, contactez votre pharmacie ou votre médecin.',
  },
  it: {
    why: 'Perché le è raccomandato',
    status: 'Il suo stato vaccinale',
    basedOn: 'In base a',
    age: '{n} anni',
    sideEffects: 'Possibili effetti collaterali',
    common: 'Frequenti, di solito lievi',
    rare: 'Rari',
    sideEffectsSource: 'Fonte: {publisher}, «{section}», stato al {date}',
    ruleSource: 'Regola: {document}, {section}',
    translated: 'Tradotto dal testo originale tedesco.',
    decision: 'La decisione finale spetta al farmacista insieme a lei. Se dopo la vaccinazione non si sente bene, contatti la farmacia o il medico.',
  },
} satisfies Record<Lang, Record<string, string>>;

type Texts = Record<Lang, string>;

/**
 * Plain-language sentence per engine reason key. Dates arrive formatted. Keys not listed
 * here fall back to a neutral sentence per status (see patientReason).
 */
export const PATIENT_REASONS: Record<string, Texts> = {
  'influenza.due_age': {
    en: 'The Swiss vaccination plan recommends a flu vaccination every autumn from age 65.',
    de: 'Der Schweizerische Impfplan empfiehlt ab 65 Jahren jeden Herbst eine Grippeimpfung.',
    fr: 'Le plan de vaccination suisse recommande une vaccination contre la grippe chaque automne dès 65 ans.',
    it: 'Il piano svizzero di vaccinazione raccomanda la vaccinazione antinfluenzale ogni autunno dai 65 anni.',
  },
  'influenza.due_risk': {
    en: 'A yearly flu vaccination is recommended for people with a higher risk of complications.',
    de: 'Für Menschen mit erhöhtem Risiko für Komplikationen wird jedes Jahr eine Grippeimpfung empfohlen.',
    fr: 'Une vaccination annuelle contre la grippe est recommandée aux personnes à risque accru de complications.',
    it: 'La vaccinazione antinfluenzale annuale è raccomandata alle persone con un rischio accresciuto di complicazioni.',
  },
  'influenza.due_contact': {
    en: 'A yearly flu vaccination is recommended for people in regular contact with people at higher risk, to help protect them.',
    de: 'Wer regelmässig Kontakt mit besonders gefährdeten Menschen hat, sollte sich jedes Jahr gegen Grippe impfen, um sie zu schützen.',
    fr: 'Une vaccination annuelle est recommandée aux personnes en contact régulier avec des personnes vulnérables, pour les protéger.',
    it: 'La vaccinazione annuale è raccomandata a chi ha contatti regolari con persone vulnerabili, per proteggerle.',
  },
  'influenza.done_this_season': {
    en: 'You have already been vaccinated this season ({date}).',
    de: 'Sie sind in dieser Saison bereits geimpft ({date}).',
    fr: 'Vous êtes déjà vacciné·e pour cette saison ({date}).',
    it: 'È già vaccinato/a per questa stagione ({date}).',
  },
  'covid_19.due_age': {
    en: 'One COVID-19 dose this autumn or winter is recommended from age 65.',
    de: 'Ab 65 Jahren wird im Herbst oder Winter eine Dosis gegen COVID-19 empfohlen.',
    fr: 'Une dose contre le COVID-19 cet automne ou cet hiver est recommandée dès 65 ans.',
    it: 'Dai 65 anni è raccomandata una dose contro la COVID-19 in autunno o inverno.',
  },
  'covid_19.due_risk': {
    en: 'One COVID-19 dose this season is recommended for people with a higher risk of severe illness.',
    de: 'Für Menschen mit erhöhtem Risiko für einen schweren Verlauf wird in dieser Saison eine Dosis gegen COVID-19 empfohlen.',
    fr: 'Une dose contre le COVID-19 cette saison est recommandée aux personnes à risque accru de forme grave.',
    it: 'Una dose contro la COVID-19 in questa stagione è raccomandata alle persone a rischio accresciuto di decorso grave.',
  },
  'tbe.start_series': {
    en: 'Recommended for people who live in or visit tick risk areas. The basic series has 3 doses.',
    de: 'Empfohlen für Menschen, die in einem Zecken-Risikogebiet wohnen oder sich dort aufhalten. Die Grundimpfung umfasst 3 Dosen.',
    fr: 'Recommandé aux personnes qui vivent ou séjournent dans une zone à risque de tiques. La vaccination de base comprend 3 doses.',
    it: 'Raccomandato a chi vive o soggiorna in una zona a rischio di zecche. La vaccinazione di base comprende 3 dosi.',
  },
  'tbe.booster_due': {
    en: 'Your TBE booster has been due since {due_since}.',
    de: 'Ihre FSME-Auffrischimpfung ist seit dem {due_since} fällig.',
    fr: 'Votre rappel contre l’encéphalite à tiques est à faire depuis le {due_since}.',
    it: 'Il suo richiamo contro l’encefalite da zecche è previsto dal {due_since}.',
  },
  'tbe.protected_until': {
    en: 'Your record shows a complete TBE series. Next booster from {next}.',
    de: 'Laut Impfausweis ist die FSME-Impfung vollständig. Nächste Auffrischung ab {next}.',
    fr: 'Selon le carnet, la vaccination contre l’encéphalite à tiques est complète. Prochain rappel dès le {next}.',
    it: 'Secondo il libretto la vaccinazione contro l’encefalite da zecche è completa. Prossimo richiamo dal {next}.',
  },
  'herpes_zoster.start_series': {
    en: 'Shingles vaccination is recommended from age 65 as 2 doses. The second dose follows from {dose2}.',
    de: 'Die Gürtelrose-Impfung wird ab 65 Jahren mit 2 Dosen empfohlen. Die zweite Dosis folgt ab dem {dose2}.',
    fr: 'La vaccination contre le zona est recommandée dès 65 ans en 2 doses. La deuxième dose suit dès le {dose2}.',
    it: 'La vaccinazione contro l’herpes zoster è raccomandata dai 65 anni in 2 dosi. La seconda dose segue dal {dose2}.',
  },
  'herpes_zoster.immunodeficient.start_series': {
    en: 'Shingles vaccination is recommended as 2 doses for people with a weakened immune system. The second dose follows from {dose2}.',
    de: 'Bei geschwächtem Immunsystem wird die Gürtelrose-Impfung mit 2 Dosen empfohlen. Die zweite Dosis folgt ab dem {dose2}.',
    fr: 'En cas de système immunitaire affaibli, la vaccination contre le zona est recommandée en 2 doses. La deuxième dose suit dès le {dose2}.',
    it: 'In caso di sistema immunitario indebolito la vaccinazione contro l’herpes zoster è raccomandata in 2 dosi. La seconda dose segue dal {dose2}.',
  },
  'herpes_zoster.dose2_due': {
    en: 'Your second shingles dose has been due since {date}. It completes the protection.',
    de: 'Ihre zweite Dosis gegen Gürtelrose ist seit dem {date} fällig. Sie vervollständigt den Schutz.',
    fr: 'Votre deuxième dose contre le zona est à faire depuis le {date}. Elle complète la protection.',
    it: 'La sua seconda dose contro l’herpes zoster è prevista dal {date}. Completa la protezione.',
  },
  'herpes_zoster.dose2_on': {
    en: 'First dose received. The second dose is planned from {date}.',
    de: 'Erste Dosis erhalten. Die zweite Dosis ist ab dem {date} geplant.',
    fr: 'Première dose reçue. La deuxième dose est prévue dès le {date}.',
    it: 'Prima dose ricevuta. La seconda dose è prevista dal {date}.',
  },
  'herpes_zoster.complete': {
    en: 'Your record shows both shingles doses.',
    de: 'Laut Impfausweis haben Sie beide Dosen gegen Gürtelrose erhalten.',
    fr: 'Selon le carnet, vous avez reçu les deux doses contre le zona.',
    it: 'Secondo il libretto ha ricevuto entrambe le dosi contro l’herpes zoster.',
  },
  'dt.booster_due': {
    en: 'Your diphtheria and tetanus booster has been due since {due_since}.',
    de: 'Ihre Auffrischimpfung gegen Diphtherie und Tetanus ist seit dem {due_since} fällig.',
    fr: 'Votre rappel contre la diphtérie et le tétanos est à faire depuis le {due_since}.',
    it: 'Il suo richiamo contro difterite e tetano è previsto dal {due_since}.',
  },
  'dt.protected_until': {
    en: 'Your diphtheria and tetanus protection is up to date. Next booster from {next}.',
    de: 'Ihr Schutz gegen Diphtherie und Tetanus ist aktuell. Nächste Auffrischung ab {next}.',
    fr: 'Votre protection contre la diphtérie et le tétanos est à jour. Prochain rappel dès le {next}.',
    it: 'La sua protezione contro difterite e tetano è aggiornata. Prossimo richiamo dal {next}.',
  },
  'dt.basic_incomplete': {
    en: 'Your record shows {received} of {required} basic doses. The missing doses can be caught up.',
    de: 'Im Impfausweis sind {received} von {required} Grunddosen eingetragen. Die fehlenden Dosen können nachgeholt werden.',
    fr: 'Le carnet indique {received} doses de base sur {required}. Les doses manquantes peuvent être rattrapées.',
    it: 'Il libretto riporta {received} dosi di base su {required}. Le dosi mancanti possono essere recuperate.',
  },
  'dt.no_documented_dose': {
    en: 'No diphtheria or tetanus dose is documented. A doctor will plan the basic series with you.',
    de: 'Es ist keine Dosis gegen Diphtherie oder Tetanus eingetragen. Eine Ärztin oder ein Arzt plant die Grundimpfung mit Ihnen.',
    fr: 'Aucune dose contre la diphtérie ou le tétanos n’est inscrite. Un·e médecin planifiera la vaccination de base avec vous.',
    it: 'Non è registrata alcuna dose contro difterite o tetano. Un medico pianificherà con lei la vaccinazione di base.',
  },
  'pertussis.due_at_25': {
    en: 'A one-time whooping cough booster is recommended at age 25.',
    de: 'Mit 25 Jahren wird eine einmalige Auffrischung gegen Keuchhusten empfohlen.',
    fr: 'Un rappel unique contre la coqueluche est recommandé à 25 ans.',
    it: 'A 25 anni è raccomandato un richiamo unico contro la pertosse.',
  },
  'pertussis.infant_contact_due': {
    en: 'Recommended for people in regular contact with babies under 6 months, to help protect them.',
    de: 'Empfohlen bei regelmässigem Kontakt mit Säuglingen unter 6 Monaten, um sie zu schützen.',
    fr: 'Recommandé en cas de contact régulier avec des nourrissons de moins de 6 mois, pour les protéger.',
    it: 'Raccomandato in caso di contatti regolari con lattanti sotto i 6 mesi, per proteggerli.',
  },
  'pertussis.infant_contact_protected': {
    en: 'Your whooping cough protection is up to date until {next}.',
    de: 'Ihr Schutz gegen Keuchhusten ist bis {next} aktuell.',
    fr: 'Votre protection contre la coqueluche est à jour jusqu’au {next}.',
    it: 'La sua protezione contro la pertosse è aggiornata fino al {next}.',
  },
  'pneumococcal.one_dose_age': {
    en: 'A single pneumococcal dose is recommended from age 65.',
    de: 'Ab 65 Jahren wird eine einmalige Impfung gegen Pneumokokken empfohlen.',
    fr: 'Une dose unique contre les pneumocoques est recommandée dès 65 ans.',
    it: 'Dai 65 anni è raccomandata una dose unica contro gli pneumococchi.',
  },
  'pneumococcal.one_dose_risk': {
    en: 'A single pneumococcal dose is recommended for people with a higher risk of serious infection.',
    de: 'Für Menschen mit erhöhtem Risiko für schwere Infektionen wird eine einmalige Impfung gegen Pneumokokken empfohlen.',
    fr: 'Une dose unique contre les pneumocoques est recommandée aux personnes à risque accru d’infection grave.',
    it: 'Una dose unica contro gli pneumococchi è raccomandata alle persone a rischio accresciuto di infezione grave.',
  },
  'pneumococcal.higher_valent_due': {
    en: 'After your earlier pneumococcal vaccination, one dose of a vaccine covering more types is recommended.',
    de: 'Nach Ihrer früheren Pneumokokken-Impfung wird eine Dosis eines Impfstoffs empfohlen, der mehr Typen abdeckt.',
    fr: 'Après votre vaccination antérieure, une dose d’un vaccin couvrant plus de types de pneumocoques est recommandée.',
    it: 'Dopo la sua vaccinazione precedente è raccomandata una dose di un vaccino che copre più tipi di pneumococco.',
  },
  'pneumococcal.complete': {
    en: 'Your record shows a pneumococcal vaccination ({date}).',
    de: 'Laut Impfausweis sind Sie gegen Pneumokokken geimpft ({date}).',
    fr: 'Selon le carnet, vous êtes vacciné·e contre les pneumocoques ({date}).',
    it: 'Secondo il libretto è vaccinato/a contro gli pneumococchi ({date}).',
  },
  'men_acwy.catch_up': {
    en: 'A catch-up vaccination is recommended up to the 20th birthday ({until}).',
    de: 'Eine Nachholimpfung wird bis zum 20. Geburtstag empfohlen ({until}).',
    fr: 'Un rattrapage est recommandé jusqu’au 20e anniversaire ({until}).',
    it: 'Una vaccinazione di recupero è raccomandata fino al 20° compleanno ({until}).',
  },
  'men_b.catch_up': {
    en: 'A catch-up vaccination is recommended up to the 20th birthday ({until}).',
    de: 'Eine Nachholimpfung wird bis zum 20. Geburtstag empfohlen ({until}).',
    fr: 'Un rattrapage est recommandé jusqu’au 20e anniversaire ({until}).',
    it: 'Una vaccinazione di recupero è raccomandata fino al 20° compleanno ({until}).',
  },
  'rsv.one_dose_age': {
    en: 'A single RSV dose is recommended from age 75.',
    de: 'Ab 75 Jahren wird eine einmalige Impfung gegen RSV empfohlen.',
    fr: 'Une dose unique contre le VRS est recommandée dès 75 ans.',
    it: 'Dai 75 anni è raccomandata una dose unica contro l’RSV.',
  },
  'rsv.one_dose_risk': {
    en: 'A single RSV dose is recommended for people with a higher risk of severe illness.',
    de: 'Für Menschen mit erhöhtem Risiko für einen schweren Verlauf wird eine einmalige Impfung gegen RSV empfohlen.',
    fr: 'Une dose unique contre le VRS est recommandée aux personnes à risque accru de forme grave.',
    it: 'Una dose unica contro l’RSV è raccomandata alle persone a rischio accresciuto di decorso grave.',
  },
  'rsv.single_dose_done': {
    en: 'Your record shows the single RSV dose ({date}).',
    de: 'Laut Impfausweis haben Sie die einmalige RSV-Impfung erhalten ({date}).',
    fr: 'Selon le carnet, vous avez reçu la dose unique contre le VRS ({date}).',
    it: 'Secondo il libretto ha ricevuto la dose unica contro l’RSV ({date}).',
  },
  'status.no_record': {
    en: 'Without a vaccination record the status cannot be confirmed.',
    de: 'Ohne Impfausweis lässt sich der Impfstatus nicht bestätigen.',
    fr: 'Sans carnet de vaccination, le statut ne peut pas être confirmé.',
    it: 'Senza libretto delle vaccinazioni lo stato non può essere confermato.',
  },
};

/** Neutral fallback per outcome, used when a reason key has no patient sentence. */
export const PATIENT_FALLBACK = {
  due: {
    en: 'Recommended for you according to the Swiss vaccination plan.',
    de: 'Laut Schweizerischem Impfplan für Sie empfohlen.',
    fr: 'Recommandé pour vous selon le plan de vaccination suisse.',
    it: 'Raccomandato per lei secondo il piano svizzero di vaccinazione.',
  },
  upToDate: {
    en: 'No dose is due according to your record.',
    de: 'Laut Impfausweis ist keine Dosis fällig.',
    fr: 'Selon le carnet, aucune dose n’est à faire.',
    it: 'Secondo il libretto non è prevista alcuna dose.',
  },
  notIndicated: {
    en: 'Not routinely recommended for you at the moment.',
    de: 'Für Sie derzeit nicht routinemässig empfohlen.',
    fr: 'Pas recommandé de manière systématique pour vous actuellement.',
    it: 'Al momento non raccomandato di routine per lei.',
  },
} satisfies Record<string, Texts>;

/**
 * English and Italian versions of the side-effect texts in rules/vaccine_info, which hold
 * German and French only. Same key, same meaning as the German source text.
 */
export const SIDE_EFFECT_TRANSLATIONS: Record<string, Pick<Texts, 'en' | 'it'>> = {
  'info.side.local_redness_swelling_pain': { en: 'Redness, swelling or pain where the injection was given', it: 'Arrossamento, gonfiore o dolore nel punto d’iniezione' },
  'info.side.injection_pain': { en: 'Pain where the injection was given', it: 'Dolore nel punto d’iniezione' },
  'info.side.headache': { en: 'Headache', it: 'Mal di testa' },
  'info.side.tiredness': { en: 'Tiredness', it: 'Stanchezza' },
  'info.side.muscle_pain': { en: 'Muscle or limb pain', it: 'Dolori muscolari o agli arti' },
  'info.side.joint_pain': { en: 'Joint pain', it: 'Dolori articolari' },
  'info.side.nausea': { en: 'Nausea', it: 'Nausea' },
  'info.side.fever': { en: 'Fever', it: 'Febbre' },
  'info.side.fever_below_39': { en: 'Fever, usually below 39 °C', it: 'Febbre, di solito sotto i 39 °C' },
  'info.side.arm_swelling': { en: 'Temporary swelling of the arm', it: 'Gonfiore passeggero del braccio' },
  'info.side.allergy_skin_very_rare': { en: 'Hypersensitivity with skin redness or itching (very rare); stronger reactions up to circulatory collapse are extremely rare (fewer than 1 in a million)', it: 'Ipersensibilità con arrossamento della pelle o prurito (molto rara); reazioni più forti fino al collasso circolatorio sono estremamente rare (meno di 1 su un milione)' },
  'info.covid_19.side.local': { en: 'Pain, redness or swelling where the injection was given', it: 'Dolore, arrossamento o gonfiore nel punto d’iniezione' },
  'info.covid_19.side.muscle_joint': { en: 'Muscle and joint pain', it: 'Dolori muscolari e articolari' },
  'info.covid_19.side.fever': { en: 'Chills, feeling feverish or fever', it: 'Brividi, sensazione di febbre o febbre' },
  'info.covid_19.side.hives': { en: 'Hives (reported after booster doses)', it: 'Orticaria (segnalata dopo i richiami)' },
  'info.covid_19.side.allergy': { en: 'Severe allergic reaction (about 1 in 100,000)', it: 'Grave reazione allergica (circa 1 su 100 000)' },
  'info.covid_19.side.note': { en: 'Symptoms usually go away within a few days.', it: 'I disturbi di solito scompaiono in pochi giorni.' },
  'info.dt.side.note': { en: 'In about 5 to 15% of vaccinated people, mostly within the first 24 to 48 hours; the reactions pass quickly and leave no lasting effects.', it: 'In circa il 5–15% delle persone vaccinate, per lo più nelle prime 24–48 ore; le reazioni passano rapidamente e senza conseguenze.' },
  'info.herpes_zoster.side.pain': { en: 'Pain where the injection was given (in about 8 out of 10)', it: 'Dolore nel punto d’iniezione (in circa 8 persone su 10)' },
  'info.herpes_zoster.side.redness': { en: 'Redness or swelling where the injection was given', it: 'Arrossamento o gonfiore nel punto d’iniezione' },
  'info.herpes_zoster.side.note': { en: 'These reactions are more common than with most other vaccines.', it: 'Queste reazioni sono più frequenti che con la maggior parte degli altri vaccini.' },
  'info.influenza.side.local': { en: 'Mild reaction where the injection was given (in 10 to 40%, gone within a few hours to two days)', it: 'Lieve reazione nel punto d’iniezione (nel 10–40%, scompare in poche ore fino a due giorni)' },
  'info.influenza.side.general': { en: 'Mild general symptoms such as fever, nausea, muscle, joint pain or headache (in 5 to 10%)', it: 'Lievi disturbi generali come febbre, nausea, dolori muscolari, articolari o mal di testa (nel 5–10%)' },
  'info.influenza.side.allergy': { en: 'Severe allergic reaction (very rare, fewer than 1 in 10,000 vaccinated people), mostly with hypersensitivity to egg protein', it: 'Grave reazione allergica (molto rara, meno di 1 persona vaccinata su 10 000), per lo più in caso di ipersensibilità alle proteine dell’uovo' },
  'info.influenza.side.neuro': { en: 'Neurological events such as Guillain-Barré syndrome (very rare)', it: 'Eventi neurologici come la sindrome di Guillain-Barré (molto rari)' },
  'info.men_acwy.side.muscle_headache': { en: 'Muscle pain or headache (common in teenagers)', it: 'Dolori muscolari o mal di testa (frequenti negli adolescenti)' },
  'info.meningococcal.side.serious': { en: 'Other reported problems (extremely rare, 1 in 100,000 to 1 in a million)', it: 'Altri problemi segnalati (estremamente rari, da 1 su 100 000 a 1 su un milione)' },
  'info.men_b.side.general': { en: 'Fever, feeling unwell or reactions where the injection was given (also in teenagers and adults)', it: 'Febbre, malessere o reazioni nel punto d’iniezione (anche in adolescenti e adulti)' },
  'info.pneumococcal.side.serious': { en: 'Serious side effects (extremely rare, 1 in 100,000 to 1 in a million)', it: 'Effetti collaterali gravi (estremamente rari, da 1 su 100 000 a 1 su un milione)' },
  'info.pneumococcal.side.note': { en: 'The vaccine is considered well tolerated. The frequency data come mainly from vaccinating children.', it: 'Il vaccino è considerato ben tollerato. I dati sulla frequenza provengono soprattutto dalla vaccinazione dei bambini.' },
  'info.rsv.side.note': { en: 'How often symptoms occur differs between vaccines.', it: 'La frequenza dei disturbi varia a seconda del vaccino.' },
  'info.tbe.side.local': { en: 'Redness, slight swelling or pain where the injection was given (in about one in three people, gone after 1 to 2 days)', it: 'Arrossamento, leggero gonfiore o dolore nel punto d’iniezione (in circa una persona su tre, scompare dopo 1–2 giorni)' },
  'info.tbe.side.allergy': { en: 'Severe allergic reaction (very rare, 1 to 2 per million doses)', it: 'Grave reazione allergica (molto rara, 1–2 per milione di dosi)' },
  'info.tbe.side.neuro': { en: 'Serious neurological side effects (very rare)', it: 'Gravi effetti collaterali neurologici (molto rari)' },
};
