// Plain-language, brand-free patient explanations and localized copy for the 1-page patient PDF
// and on-screen patient handout (Part A of the case brief).
// Neutral wording based on BAG / EKIF Swiss Vaccination Plan 2026 & Infovac. No brand names, no diagnosis.
import type { Target, Text } from "../engine/types";

export type PatientLanguage = "de" | "fr" | "en";

export interface VaccineExplainer {
  name: string;
  shortName: string;
  protectsAgainst: string;
  commonSideEffects: string;
}

export interface PatientCopy {
  docTitle: string;
  docSubtitle: string;
  reassuranceLine: string;
  metaDate: string;
  metaCanton: string;
  metaAge: (age: number) => string;
  metaReference: string;

  sectionRecommended: string;
  sectionRecommendedHint: string;
  sectionNoneDueTitle: string;
  sectionNoneDueBody: string;
  sectionSameVisit: string;
  sectionUpcoming: string;
  sectionOther: string;
  sectionNextSteps: string;
  sectionNotesTitle: string;
  sectionNotesHint: string;

  badgeBooster: string;
  badgeRecommended: string;
  badgeUpToDate: string;
  badgeNotNeeded: string;
  badgeClarify: string;
  badgeNextDose: (date: string) => string;

  labelProtects: string;
  labelWhy: string;
  labelWhere: string;
  labelCost: string;
  labelSideEffects: string;
  labelNote: string;

  wherePharmacy: (canton: string) => string;
  whereFollowUp: (canton: string) => string;
  whereDoctor: (reason: string) => string;
  whereDoctorCantonList: (canton: string) => string;
  whereDoctorMinAge: (age: number, canton: string) => string;
  whereClarifyDt: string;

  costCovered: (asOf: string) => string;
  costPrescription: (asOf: string) => string;
  costSelfPay: string;
  costNotYetEffective: (asOf: string) => string;
  costCheck: string;

  sameVisitAllowed: string;
  sameVisitInterval: string;
  sameVisitCheck: string;

  otherNoAction: string;
  otherClarifyQuestion: string;
  otherClarifyReview: string;
  otherClarifyNoRecord: string;

  nextSteps: string[];
  footerSourcesLabel: string;
  footerSourcesValue: (canton: string, rulesVersion: string) => string;
  footerMoreInfo: string;
  footerDisclaimer: string;
  footerPrivacy: string;
  pdfFilePrefix: string;
}

export const FRENCH_CANTONS = new Set(["GE", "VD", "NE", "JU", "FR"]);

export function defaultPatientLanguage(canton: string): PatientLanguage {
  if (FRENCH_CANTONS.has(canton)) return "fr";
  if (canton) return "de";
  return "de";
}

export function formatSwissDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

export const VACCINE_EXPLAINERS: Record<PatientLanguage, Record<Target, VaccineExplainer>> = {
  de: {
    influenza: {
      name: "Saisonale Grippe (Influenza)",
      shortName: "Grippe",
      protectsAgainst: "Saisonale Grippe und schwere Verläufe wie Lungenentzündungen im Winter.",
      commonSideEffects: "Häufig leichte Rötung oder Druckgefühl am Arm, selten 1–2 Tage Müdigkeit oder leichtes Fieber.",
    },
    covid_19: {
      name: "COVID-19",
      shortName: "COVID-19",
      protectsAgainst: "Schwere COVID-19-Verläufe und damit verbundene Spitalaufenthalte.",
      commonSideEffects: "Häufig leichte Schmerzen an der Einstichstelle, 1–2 Tage Müdigkeit, Kopf- oder Gliederschmerzen.",
    },
    tbe: {
      name: "Zeckenimpfung (FSME)",
      shortName: "FSME (Zecken)",
      protectsAgainst: "Durch Zecken übertragene Hirnhaut- und Gehirnentzündung (FSME).",
      commonSideEffects: "Oft kurzzeitige Rötung oder Schmerzen am Arm, gelegentlich leichte Müdigkeit oder Kopfschmerzen.",
    },
    herpes_zoster: {
      name: "Gürtelrose (Herpes zoster)",
      shortName: "Gürtelrose",
      protectsAgainst: "Gürtelrose und lang anhaltende Nervenschmerzen nach einem Ausschlag (2 Dosen).",
      commonSideEffects: "Häufig 1–3 Tage Schmerzen am Arm, Müdigkeit, Muskelschmerzen oder leichtes Fieber — klingt rasch ab.",
    },
    dt: {
      name: "Diphtherie & Tetanus (Wundstarrkrampf)",
      shortName: "Diphtherie / Tetanus",
      protectsAgainst: "Wundstarrkrampf (Tetanus) und Diphtherie — hält den langfristigen Schutz aufrecht.",
      commonSideEffects: "Meist nur leichte Rötung, Schwellung oder Druckgefühl an der Einstichstelle für 1–2 Tage.",
    },
    pertussis: {
      name: "Keuchhusten (Pertussis)",
      shortName: "Keuchhusten",
      protectsAgainst: "Langwierigen Husten und die Ansteckung von Säuglingen im eigenen Umfeld.",
      commonSideEffects: "Meist leichte Schmerzen oder Rötung am Arm für 1–2 Tage, selten kurzzeitige Müdigkeit.",
    },
    pneumococcal: {
      name: "Pneumokokken",
      shortName: "Pneumokokken",
      protectsAgainst: "Schwere bakterielle Infektionen wie Lungenentzündung und Blutvergiftung (einmalig).",
      commonSideEffects: "Gelegentlich Schmerzen oder Rötung am Arm, leichte Müdigkeit oder Muskelschmerzen für 1–2 Tage.",
    },
    men_acwy: {
      name: "Meningokokken ACWY",
      shortName: "Meningokokken ACWY",
      protectsAgainst: "Seltene, aber schwere Hirnhautentzündungen durch Meningokokken-Bakterien.",
      commonSideEffects: "Häufig leichte Rötung oder Druckgefühl am Arm, gelegentlich 1–2 Tage Kopfschmerzen oder Müdigkeit.",
    },
    men_b: {
      name: "Meningokokken B",
      shortName: "Meningokokken B",
      protectsAgainst: "Schwere Infektionen und Hirnhautentzündung durch Meningokokken der Gruppe B.",
      commonSideEffects: "Häufig Schmerzen an der Einstichstelle, gelegentlich 1–2 Tage Müdigkeit oder leichtes Fieber.",
    },
    rsv: {
      name: "RSV (Respiratorisches Synzytial-Virus)",
      shortName: "RSV",
      protectsAgainst: "Schwere Atemwegsinfektionen und Lungenentzündungen durch RSV im höheren Alter (einmalig).",
      commonSideEffects: "Meist leichte Schmerzen am Arm, gelegentlich Müdigkeit, Kopf- oder Muskelschmerzen für 1–2 Tage.",
    },
  },
  fr: {
    influenza: {
      name: "Grippe saisonnière (Influenza)",
      shortName: "Grippe",
      protectsAgainst: "La grippe saisonnière et ses complications sévères, comme la pneumonie.",
      commonSideEffects: "Souvent légère rougeur ou douleur au bras, parfois 1 à 2 jours de fatigue ou légère fièvre.",
    },
    covid_19: {
      name: "COVID-19",
      shortName: "COVID-19",
      protectsAgainst: "Les formes graves de COVID-19 et le risque d'hospitalisation.",
      commonSideEffects: "Souvent douleur au point d'injection, 1 à 2 jours de fatigue, maux de tête ou courbatures.",
    },
    tbe: {
      name: "Encéphalite à tiques (FSME)",
      shortName: "FSME (tiques)",
      protectsAgainst: "L'inflammation du cerveau et des méninges transmise par les tiques.",
      commonSideEffects: "Souvent rougeur ou douleur passagère au bras, parfois légère fatigue ou maux de tête.",
    },
    herpes_zoster: {
      name: "Zona (Herpès zoster)",
      shortName: "Zona",
      protectsAgainst: "Le zona et les douleurs nerveuses durables pouvant suivre l'éruption (2 doses).",
      commonSideEffects: "Fréquent : 1 à 3 jours de douleur au bras, fatigue, douleurs musculaires ou légère fièvre.",
    },
    dt: {
      name: "Diphtérie & Tétanos",
      shortName: "Diphtérie / Tétanos",
      protectsAgainst: "Le tétanos et la diphtérie — maintient une protection durable.",
      commonSideEffects: "En général légère rougeur, gonflement ou sensibilité au point d'injection pendant 1 à 2 jours.",
    },
    pertussis: {
      name: "Coqueluche (Pertussis)",
      shortName: "Coqueluche",
      protectsAgainst: "Une toux prolongée et la transmission aux nourrissons de l'entourage.",
      commonSideEffects: "Généralement légère douleur ou rougeur au bras pendant 1 à 2 jours, parfois légère fatigue.",
    },
    pneumococcal: {
      name: "Pneumocoques",
      shortName: "Pneumocoques",
      protectsAgainst: "Des infections bactériennes graves, notamment la pneumonie (dose unique).",
      commonSideEffects: "Parfois douleur ou rougeur au bras, légère fatigue ou douleurs musculaires pendant 1 à 2 jours.",
    },
    men_acwy: {
      name: "Méningocoques ACWY",
      shortName: "Méningocoques ACWY",
      protectsAgainst: "Des méningites bactériennes rares mais graves (groupes A, C, W, Y).",
      commonSideEffects: "Souvent légère douleur ou rougeur au bras, parfois 1 à 2 jours de fatigue ou maux de tête.",
    },
    men_b: {
      name: "Méningocoques B",
      shortName: "Méningocoques B",
      protectsAgainst: "Les infections graves et méningites causées par les méningocoques du groupe B.",
      commonSideEffects: "Souvent douleur au point d'injection, parfois 1 à 2 jours de fatigue ou légère fièvre.",
    },
    rsv: {
      name: "VRS (Virus respiratoire syncytial)",
      shortName: "VRS",
      protectsAgainst: "Les infections respiratoires sévères dues au VRS chez les seniors (dose unique).",
      commonSideEffects: "Surtout légère douleur au bras, parfois fatigue, maux de tête ou courbatures pendant 1 à 2 jours.",
    },
  },
  en: {
    influenza: {
      name: "Seasonal Flu (Influenza)",
      shortName: "Flu",
      protectsAgainst: "Seasonal flu and serious winter complications such as pneumonia.",
      commonSideEffects: "Often mild redness or soreness in the arm; occasionally 1-2 days of tiredness or mild fever.",
    },
    covid_19: {
      name: "COVID-19",
      shortName: "COVID-19",
      protectsAgainst: "Severe COVID-19 illness and hospital stays.",
      commonSideEffects: "Often soreness at the injection site; 1-2 days of tiredness, headache, or mild body aches.",
    },
    tbe: {
      name: "Tick-Borne Encephalitis (TBE / FSME)",
      shortName: "TBE (Ticks)",
      protectsAgainst: "Brain and nervous-system inflammation transmitted by tick bites.",
      commonSideEffects: "Often short-lived redness or tenderness in the arm; occasionally mild tiredness or headache.",
    },
    herpes_zoster: {
      name: "Shingles (Herpes Zoster)",
      shortName: "Shingles",
      protectsAgainst: "Shingles and long-lasting nerve pain after a shingles rash (2 doses).",
      commonSideEffects: "Commonly 1-3 days of arm soreness, tiredness, muscle aches, or mild fever — settles quickly.",
    },
    dt: {
      name: "Diphtheria & Tetanus",
      shortName: "Diphtheria / Tetanus",
      protectsAgainst: "Tetanus (lockjaw) and diphtheria — maintains long-term protection.",
      commonSideEffects: "Usually only mild redness, swelling, or soreness at the injection site for 1-2 days.",
    },
    pertussis: {
      name: "Whooping Cough (Pertussis)",
      shortName: "Whooping Cough",
      protectsAgainst: "Prolonged coughing illness and spreading infection to young babies around you.",
      commonSideEffects: "Usually mild arm soreness or redness for 1-2 days, rarely brief tiredness.",
    },
    pneumococcal: {
      name: "Pneumococcal Disease",
      shortName: "Pneumococcal",
      protectsAgainst: "Serious bacterial lung infections (pneumonia) and bloodstream infections (1 dose).",
      commonSideEffects: "Occasionally arm soreness or redness, mild tiredness, or muscle aches for 1-2 days.",
    },
    men_acwy: {
      name: "Meningococcal ACWY",
      shortName: "Meningococcal ACWY",
      protectsAgainst: "Rare but serious bacterial meningitis caused by groups A, C, W, and Y.",
      commonSideEffects: "Often mild arm soreness or redness; occasionally 1-2 days of headache or tiredness.",
    },
    men_b: {
      name: "Meningococcal B",
      shortName: "Meningococcal B",
      protectsAgainst: "Serious bacterial meningitis and bloodstream infections caused by group B.",
      commonSideEffects: "Often soreness at the injection site; occasionally 1-2 days of tiredness or mild fever.",
    },
    rsv: {
      name: "RSV (Respiratory Syncytial Virus)",
      shortName: "RSV",
      protectsAgainst: "Severe lower respiratory tract infections caused by RSV in older adults (1 dose).",
      commonSideEffects: "Mostly mild arm soreness; occasionally tiredness, headache, or muscle aches for 1-2 days.",
    },
  },
};

export const PATIENT_COPY: Record<PatientLanguage, PatientCopy> = {
  de: {
    docTitle: "Ihre persönliche Impfübersicht",
    docSubtitle: "Zusammenfassung Ihrer Impfberatung in der Apotheke — zum in Ruhe Durchlesen zu Hause",
    reassuranceLine: "Nehmen Sie sich gerne Zeit zum Überlegen. Sie entscheiden selbst, ob und wann Sie sich impfen lassen möchten.",
    metaDate: "Datum",
    metaCanton: "Apotheke im Kanton",
    metaAge: (age) => `Alter: ${age} Jahre`,
    metaReference: "Grundlage: Schweizerischer Impfplan (BAG / EKIF 2026)",

    sectionRecommended: "Aktuell für Sie empfohlene Impfungen",
    sectionRecommendedHint: "Auf Basis Ihres Alters, Ihres Impfausweises und Ihrer Angaben geprüft.",
    sectionNoneDueTitle: "Aktuell ist keine Impfung fällig",
    sectionNoneDueBody: "Nach den geprüften Angaben sind für die ausgewählten Impfungen derzeit keine Impfungen nötig oder es stehen noch offene Fragen aus.",
    sectionSameVisit: "Mehrere Impfungen gleichzeitig?",
    sectionUpcoming: "Nächste geplante Termine zum Vormerken",
    sectionOther: "Weitere geprüfte Impfungen im Überblick",
    sectionNextSteps: "Ihre nächsten Schritte — in aller Ruhe",
    sectionNotesTitle: "Platz für Ihre Fragen oder Notizen",
    sectionNotesHint: "Notieren Sie gerne Fragen für Ihren nächsten Besuch in der Apotheke oder bei Ihrer Ärztin / Ihrem Arzt:",

    badgeBooster: "Auffrischung fällig",
    badgeRecommended: "Empfohlen",
    badgeUpToDate: "Aktuell",
    badgeNotNeeded: "Derzeit nicht nötig",
    badgeClarify: "Noch abklären",
    badgeNextDose: (d) => `Ab ${d}`,

    labelProtects: "Schützt vor",
    labelWhy: "Warum empfohlen",
    labelWhere: "Wo möglich",
    labelCost: "Kosten / Kasse",
    labelSideEffects: "Übliche Reaktionen",
    labelNote: "Wichtiger Hinweis",

    wherePharmacy: (c) => `Direkt in der Apotheke möglich (Kanton ${c})`,
    whereFollowUp: (c) => `Erste Dosis beim Arzt; Folgeimpfungen in der Apotheke möglich (Kanton ${c})`,
    whereDoctor: (reason) => `Bitte mit Ärztin / Arzt besprechen (${reason})`,
    whereDoctorCantonList: (c) => `In der Arztpraxis (im Kanton ${c} nicht in Apotheken erlaubt)`,
    whereDoctorMinAge: (age, c) => `In der Arztpraxis (Apotheke im Kanton ${c} erst ab ${age} Jahren)`,
    whereClarifyDt: "Bitte in der Apotheke oder Arztpraxis klären (Auffrischung erfolgt meist als dTpa-Kombiimpfung)",

    costCovered: (asOf) => `Grundversicherung (OKP) ab ${asOf} (Franchise / Selbstbehalt vorbehalten)`,
    costPrescription: (asOf) => `Grundversicherung (OKP) ab ${asOf} mit ärztlicher Verordnung`,
    costSelfPay: "Keine Übernahme durch die Grundversicherung (Selbstzahlung — Preis in Apotheke erfragen)",
    costNotYetEffective: (asOf) => `Neue Kassenregelung für Apotheken gilt ab ${asOf} — aktuelle Kosten bitte in der Apotheke erfragen`,
    costCheck: "Kostenübernahme bitte in der Apotheke oder bei Ihrer Krankenkasse klären",

    sameVisitAllowed: "Ja — diese Impfungen sind inaktivierte Impfstoffe und können am selben Termin gegeben werden, oder auf Wunsch auch auf separate Termine verteilt.",
    sameVisitInterval: "Zwischen einzelnen Impfungen ist ein Abstand nötig — Ihre Apotheke plant gerne die passenden Termine mit Ihnen.",
    sameVisitCheck: "Bitte klären Sie mit der Apotheke oder Ärztin / dem Arzt, welche Impfungen am selben Termin kombiniert werden sollen.",

    otherNoAction: "Derzeit nicht empfohlen / keine Impfung nötig",
    otherClarifyQuestion: "Weitere Angaben nötig — gemeinsam besprechen",
    otherClarifyReview: "Eintrag im Impfausweis bitte kurz prüfen lassen",
    otherClarifyNoRecord: "Kein Impfnachweis vorhanden — bitte mit Arzt besprechen",

    nextSteps: [
      "Besprechen Sie offene Fragen gerne mit Ihrer Familie, Ihrer Apotheke oder Ihrer Hausärztin / Ihrem Hausarzt.",
      "Falls Sie sich für eine Impfung entscheiden, bringen Sie bitte Ihren Impfausweis und Ihre Krankenkassenkarte mit.",
      "Wenn bei einer Impfung ein Arztbesuch vermerkt ist, nehmen Sie dieses Blatt gerne mit in Ihre Arztpraxis.",
    ],
    footerSourcesLabel: "Offizielle Grundlagen",
    footerSourcesValue: (canton, ver) => `BAG / EKIF Schweizerischer Impfplan 2026 · Kantonale Regelung (${canton}) · BAG KLV Art. 12a (ab 01.01.2027) · Regelstand ${ver}`,
    footerMoreInfo: "Neutrale Informationen: www.infovac.ch · www.bag.admin.ch/de/schweizerischer-impfplan",
    footerDisclaimer: "Neutrale Information ohne Markenempfehlung und ohne medizinische Diagnose. Die persönliche Beratung und Entscheidung erfolgt gemeinsam mit Ihrer Apotheke oder Ärztin / Ihrem Arzt.",
    footerPrivacy: "Lokal erstellt — es werden keine persönlichen Daten gespeichert.",
    pdfFilePrefix: "Impfuebersicht",
  },
  fr: {
    docTitle: "Votre aperçu vaccinal personnel",
    docSubtitle: "Résumé de votre entretien en pharmacie — à lire tranquillement chez vous",
    reassuranceLine: "Prenez le temps d'y réfléchir. Vous décidez librement si et quand vous souhaitez vous faire vacciner.",
    metaDate: "Date",
    metaCanton: "Pharmacie dans le canton",
    metaAge: (age) => `Âge : ${age} ans`,
    metaReference: "Base : Plan de vaccination suisse (OFSP / CFV 2026)",

    sectionRecommended: "Vaccins actuellement recommandés pour vous",
    sectionRecommendedHint: "Vérifié selon votre âge, votre carnet de vaccination et vos indications.",
    sectionNoneDueTitle: "Aucun vaccin n'est dû actuellement",
    sectionNoneDueBody: "Selon les informations vérifiées, aucun des vaccins sélectionnés n'est nécessaire pour l'instant ou certains points restent à clarifier.",
    sectionSameVisit: "Plusieurs vaccins lors de la même visite ?",
    sectionUpcoming: "Prochaines dates à noter",
    sectionOther: "Autres vaccins vérifiés en un coup d'œil",
    sectionNextSteps: "Vos prochaines étapes — en toute sérénité",
    sectionNotesTitle: "Espace pour vos questions ou notes",
    sectionNotesHint: "Notez ici vos questions pour votre prochaine visite en pharmacie ou chez votre médecin :",

    badgeBooster: "Rappel dû",
    badgeRecommended: "Recommandé",
    badgeUpToDate: "À jour",
    badgeNotNeeded: "Non requis",
    badgeClarify: "À clarifier",
    badgeNextDose: (d) => `Dès le ${d}`,

    labelProtects: "Protège contre",
    labelWhy: "Pourquoi recommandé",
    labelWhere: "Où se faire vacciner",
    labelCost: "Coûts / Assurance",
    labelSideEffects: "Réactions courantes",
    labelNote: "Remarque importante",

    wherePharmacy: (c) => `Possible directement en pharmacie (Canton ${c})`,
    whereFollowUp: (c) => `1re dose chez le médecin ; doses suivantes possibles en pharmacie (Canton ${c})`,
    whereDoctor: (reason) => `À discuter avec votre médecin (${reason})`,
    whereDoctorCantonList: (c) => `Au cabinet médical (non autorisé en pharmacie dans le canton ${c})`,
    whereDoctorMinAge: (age, c) => `Au cabinet médical (pharmacie dès ${age} ans dans le canton ${c})`,
    whereClarifyDt: "À clarifier en pharmacie ou chez le médecin (rappel généralement effectué avec un vaccin combiné dTpa)",

    costCovered: (asOf) => `Pris en charge par l'assurance de base (AOS) dès le ${asOf} (franchise / quote-part)`,
    costPrescription: (asOf) => `Assurance de base (AOS) dès le ${asOf} sur ordonnance médicale`,
    costSelfPay: "Non remboursé par l'assurance de base (à votre charge — demandez le tarif en pharmacie)",
    costNotYetEffective: (asOf) => `Nouvelle prise en charge en pharmacie dès le ${asOf} — demandez les coûts actuels en pharmacie`,
    costCheck: "Prise en charge à vérifier en pharmacie ou auprès de votre caisse maladie",

    sameVisitAllowed: "Oui — ces vaccins sont inactivés et peuvent être administrés lors de la même visite, ou répartis sur plusieurs rendez-vous si vous préférez.",
    sameVisitInterval: "Un intervalle est nécessaire entre certains vaccins — votre pharmacie vous aide volontiers à planifier.",
    sameVisitCheck: "Veuillez vérifier avec votre pharmacie ou votre médecin quels vaccins combiner lors d'une même visite.",

    otherNoAction: "Non recommandé actuellement / pas d'action requise",
    otherClarifyQuestion: "Informations complémentaires nécessaires",
    otherClarifyReview: "Entrée du carnet de vaccination à vérifier",
    otherClarifyNoRecord: "Aucun justificatif vaccinal — à discuter avec votre médecin",

    nextSteps: [
      "Discutez librement de vos questions avec vos proches, votre pharmacie ou votre médecin de famille.",
      "Si vous souhaitez vous faire vacciner, pensez à apporter votre carnet de vaccination et votre carte d'assurance.",
      "Si un avis médical est indiqué pour un vaccin, emportez simplement cette feuille chez votre médecin.",
    ],
    footerSourcesLabel: "Bases officielles",
    footerSourcesValue: (canton, ver) => `OFSP / CFV Plan de vaccination suisse 2026 · Règles cantonales (${canton}) · OFSP OPAS art. 12a (dès 01.01.2027) · Version ${ver}`,
    footerMoreInfo: "Informations neutres : www.infovac.ch · www.bag.admin.ch/fr/plan-de-vaccination-suisse",
    footerDisclaimer: "Information neutre, sans recommandation de marque et sans diagnostic médical. Le conseil personnalisé et la décision se font avec votre pharmacie ou votre médecin.",
    footerPrivacy: "Généré localement — aucune donnée personnelle n'est enregistrée.",
    pdfFilePrefix: "Apercu-vaccinal",
  },
  en: {
    docTitle: "Your Personal Vaccination Overview",
    docSubtitle: "Summary from your pharmacy consultation — to read calmly at home",
    reassuranceLine: "Take your time to read this through. You decide whether and when you would like to be vaccinated.",
    metaDate: "Date",
    metaCanton: "Pharmacy canton",
    metaAge: (age) => `Age: ${age} years`,
    metaReference: "Based on: Swiss Vaccination Plan (FOPH / BAG 2026)",

    sectionRecommended: "Vaccinations Currently Recommended for You",
    sectionRecommendedHint: "Checked using your age, vaccination record, and health details.",
    sectionNoneDueTitle: "No vaccination is currently due",
    sectionNoneDueBody: "Based on the details checked so far, none of the selected vaccinations are currently due, or a few details still need clarification.",
    sectionSameVisit: "Can these be given at the same visit?",
    sectionUpcoming: "Upcoming Doses to Keep in Mind",
    sectionOther: "Other Checked Vaccinations at a Glance",
    sectionNextSteps: "Your Next Steps — Take Your Time",
    sectionNotesTitle: "Space for Your Questions or Notes",
    sectionNotesHint: "Feel free to jot down questions for your next visit to the pharmacy or your doctor:",

    badgeBooster: "Booster due",
    badgeRecommended: "Recommended",
    badgeUpToDate: "Up to date",
    badgeNotNeeded: "Not needed now",
    badgeClarify: "Needs review",
    badgeNextDose: (d) => `From ${d}`,

    labelProtects: "Protects against",
    labelWhy: "Why suggested",
    labelWhere: "Where available",
    labelCost: "Cost / Insurance",
    labelSideEffects: "Usual reactions",
    labelNote: "Important note",

    wherePharmacy: (c) => `Available directly at the pharmacy (Canton ${c})`,
    whereFollowUp: (c) => `First dose at your doctor; follow-up doses possible at the pharmacy (Canton ${c})`,
    whereDoctor: (reason) => `Please discuss with your doctor (${reason})`,
    whereDoctorCantonList: (c) => `At your doctor's office (not permitted in pharmacies in Canton ${c})`,
    whereDoctorMinAge: (age, c) => `At your doctor's office (pharmacy in Canton ${c} from age ${age})`,
    whereClarifyDt: "Clarify with pharmacist or doctor (boosters in pharmacies are typically given as dTpa combination)",

    costCovered: (asOf) => `Covered by Swiss basic insurance (OKP) from ${asOf} (standard deductible/co-pay applies)`,
    costPrescription: (asOf) => `Covered by basic insurance (OKP) from ${asOf} with a doctor's prescription`,
    costSelfPay: "Not covered by basic health insurance (self-pay — please ask the pharmacy for the price)",
    costNotYetEffective: (asOf) => `New Swiss pharmacy insurance rules start ${asOf} — please ask your pharmacy about current costs`,
    costCheck: "Please check cost coverage with your pharmacy or health insurer",

    sameVisitAllowed: "Yes — these are inactivated vaccines and can be given during the same visit, or spaced out across separate visits if you prefer.",
    sameVisitInterval: "An interval is needed between certain vaccines — your pharmacy can help plan the dates.",
    sameVisitCheck: "Please ask your pharmacist or doctor which vaccines should be combined at one visit.",

    otherNoAction: "Not currently recommended / no action needed",
    otherClarifyQuestion: "More information needed — discuss together",
    otherClarifyReview: "Booklet entry needs a quick check",
    otherClarifyNoRecord: "No vaccination record available — please discuss with your doctor",

    nextSteps: [
      "Take your time and discuss any questions with your family, your pharmacist, or your family doctor.",
      "When you are ready for a vaccination, please bring your vaccination booklet and health insurance card.",
      "If a doctor's visit is noted for any vaccine, feel free to take this one-page summary with you.",
    ],
    footerSourcesLabel: "Official references",
    footerSourcesValue: (canton, ver) => `FOPH / EKIF Swiss Vaccination Plan 2026 · Cantonal rules (${canton}) · KLV Art. 12a (from 01.01.2027) · Rules ${ver}`,
    footerMoreInfo: "Neutral official info: www.infovac.ch · www.bag.admin.ch/de/schweizerischer-impfplan",
    footerDisclaimer: "Neutral information with no brand recommendations and no medical diagnosis. Personal advice and decisions are made with your pharmacist or doctor.",
    footerPrivacy: "Generated locally on this device — no personal data is stored.",
    pdfFilePrefix: "Vaccination-Overview",
  },
};

// ---------------------------------------------------------------- plain-language reason mappers

function pStr(t: Text, key: string): string {
  const v = t.params?.[key];
  if (v === undefined || v === null) return "";
  if (Array.isArray(v)) return v.map((x) => formatSwissDate(String(x))).join(", ");
  return formatSwissDate(String(v));
}

export function formatDoctorReason(key: string, lang: PatientLanguage): string {
  const map: Record<string, Record<PatientLanguage, string>> = {
    "doctor.unknown_status_no_record": {
      de: "kein Impfausweis vorhanden",
      fr: "absence de carnet de vaccination",
      en: "no vaccination record available",
    },
    "doctor.under_16": {
      de: "Alter unter 16 Jahren",
      fr: "âge inférieur à 16 ans",
      en: "under age 16",
    },
    "doctor.pregnant": {
      de: "Schwangerschaft",
      fr: "grossesse",
      en: "pregnancy",
    },
    "doctor.immunodeficient": {
      de: "geschwächtes Immunsystem",
      fr: "système immunitaire affaibli",
      en: "weakened immune system",
    },
    "doctor.dt_basic_catch_up": {
      de: "Grundimmunisierung muss vervollständigt werden",
      fr: "vaccination de base à compléter",
      en: "basic vaccination series needs completion",
    },
    "doctor.post_exposure": {
      de: "Impfung nach einem Risikoereignis / Kontakt",
      fr: "vaccination après une exposition",
      en: "post-exposure situation",
    },
    "doctor.contraindication": {
      de: "Allergie oder Gegenanzeige vermerkt",
      fr: "allergie ou contre-indication signalée",
      en: "allergy or contraindication noted",
    },
    "doctor.canton_excludes_autoimmune": {
      de: "Autoimmunerkrankung (kantonale Regelung)",
      fr: "maladie auto-immune (règle cantonale)",
      en: "autoimmune condition (cantonal rule)",
    },
    "doctor.canton_healthy_only": {
      de: "kantonale Gesundheitsvorgaben für Apotheken",
      fr: "conditions cantonales de santé en pharmacie",
      en: "cantonal health criteria for pharmacies",
    },
  };
  return map[key]?.[lang] ?? (lang === "de" ? "ärztliche Abklärung empfohlen" : lang === "fr" ? "avis médical recommandé" : "medical review recommended");
}

export function formatRecommendationReason(t: Text, lang: PatientLanguage): string {
  const date = pStr(t, "date");
  const dueSince = pStr(t, "due_since");
  const next = pStr(t, "next");
  const from = pStr(t, "from");
  const dose2 = pStr(t, "dose2");
  const until = pStr(t, "until");
  const received = pStr(t, "received");
  const required = pStr(t, "required");
  const ageFrom = pStr(t, "age_from") || "65";

  switch (t.key) {
    // Influenza
    case "influenza.due_age":
      return lang === "de"
        ? "Ab 65 Jahren wird die jährliche Grippeimpfung für die Wintersaison empfohlen."
        : lang === "fr"
          ? "Recommandé chaque automne/hiver dès 65 ans pour vous protéger durant la saison."
          : "Recommended every autumn/winter from age 65 for seasonal protection.";
    case "influenza.due_risk":
      return lang === "de"
        ? "Für Personen mit erhöhtem Risiko wird die jährliche Grippeimpfung empfohlen."
        : lang === "fr"
          ? "Recommandé chaque saison pour les personnes présentant un risque accru."
          : "Recommended this season due to increased health risk.";
    case "influenza.due_contact":
      return lang === "de"
        ? "Empfohlen zum Schutz von besonders gefährdeten Personen in Ihrem Umfeld."
        : lang === "fr"
          ? "Recommandé pour protéger les personnes vulnérables de votre entourage."
          : "Recommended to help protect vulnerable people you are in regular contact with.";
    case "influenza.done_this_season":
      return lang === "de"
        ? `Diese Saison bereits geimpft (${date}).`
        : lang === "fr"
          ? `Déjà vacciné(e) pour cette saison (${date}).`
          : `Already vaccinated for this season (${date}).`;
    case "influenza.not_recommended_may_consider":
      return lang === "de"
        ? "Derzeit nicht speziell empfohlen (auf persönlichen Wunsch möglich)."
        : lang === "fr"
          ? "Non recommandé spécifiquement (possible sur souhait personnel)."
          : "Not specifically recommended right now (optional by personal choice).";

    // COVID-19
    case "covid_19.due_age":
      return lang === "de"
        ? "Ab 65 Jahren wird für diese Herbst-/Wintersaison eine Dosis empfohlen."
        : lang === "fr"
          ? "Une dose est recommandée cet automne/hiver dès l'âge de 65 ans."
          : "One seasonal dose is recommended this autumn/winter from age 65.";
    case "covid_19.due_risk":
      return lang === "de"
        ? "Aufgrund Ihres erhöhten Risikos wird für diese Saison eine Dosis empfohlen."
        : lang === "fr"
          ? "Une dose est recommandée cette saison en raison d'un risque accru."
          : "One seasonal dose is recommended due to increased health risk.";
    case "covid_19.interval_not_reached":
      return lang === "de"
        ? `Letzte Impfung am ${pStr(t, "last")} — frühestens wieder ab ${next}.`
        : lang === "fr"
          ? `Dernière dose le ${pStr(t, "last")} — au plus tôt dès le ${next}.`
          : `Last dose on ${pStr(t, "last")} — earliest next dose from ${next}.`;
    case "covid_19.after_infection":
      return lang === "de"
        ? `Nach Infektion vom ${pStr(t, "infection")} frühestens ab ${next}.`
        : lang === "fr"
          ? `Après infection du ${pStr(t, "infection")}, au plus tôt dès le ${next}.`
          : `After infection on ${pStr(t, "infection")}, earliest next dose from ${next}.`;
    case "covid_19.not_recommended":
      return lang === "de"
        ? "Für Ihre Alters- und Risikogruppe derzeit nicht empfohlen."
        : lang === "fr"
          ? "Non recommandé actuellement pour votre âge et profil."
          : "Not currently recommended for your age and risk profile.";

    // TBE (FSME)
    case "tbe.start_series":
      return lang === "de"
        ? "In fast der ganzen Schweiz (ausser Tessin) empfohlen — Grundimpfung umfasst 3 Dosen."
        : lang === "fr"
          ? "Recommandé dans presque toute la Suisse (sauf Tessin) — vaccination de base en 3 doses."
          : "Recommended across almost all of Switzerland (except Ticino) — 3-dose initial series.";
    case "tbe.booster_due":
      return lang === "de"
        ? `Ihre 10-Jahres-Auffrischimpfung ist seit dem ${dueSince} fällig.`
        : lang === "fr"
          ? `Votre rappel tous les 10 ans est dû depuis le ${dueSince}.`
          : `Your 10-year booster has been due since ${dueSince}.`;
    case "tbe.protected_until":
      return lang === "de"
        ? `Geschützt — nächste Auffrischimpfung ab ${next}.`
        : lang === "fr"
          ? `Protégé(e) — prochain rappel dès le ${next}.`
          : `Protected — next booster due from ${next}.`;
    case "tbe.no_exposure":
      return lang === "de"
        ? "Kein Aufenthalt in einem FSME-Risikogebiet angegeben."
        : lang === "fr"
          ? "Pas d'exposition en zone à risque FSME indiquée."
          : "No stay in a TBE risk area indicated.";
    case "tbe.too_young":
      return lang === "de"
        ? `Empfohlen ab 3 Jahren${from ? ` (ab ${from})` : ""}.`
        : lang === "fr"
          ? `Recommandé dès 3 ans${from ? ` (dès le ${from})` : ""}.`
          : `Recommended from age 3${from ? ` (from ${from})` : ""}.`;

    // Herpes Zoster
    case "herpes_zoster.start_series":
    case "herpes_zoster.immunodeficient.start_series":
      return lang === "de"
        ? `Empfohlen in 2 Dosen${dose2 ? ` (2. Dosis nach ca. 2 Monaten, ab ${dose2})` : " im Abstand von ca. 2 Monaten"}.`
        : lang === "fr"
          ? `Recommandé en 2 doses${dose2 ? ` (2e dose après env. 2 mois, dès le ${dose2})` : " espacées d'env. 2 mois"}.`
          : `Recommended as 2 doses${dose2 ? ` (2nd dose about 2 months later, around ${dose2})` : " about 2 months apart"}.`;
    case "herpes_zoster.dose2_due":
    case "herpes_zoster.immunodeficient.dose2_due":
      return lang === "de"
        ? `Ihre 2. Dosis für den vollständigen Schutz ist seit dem ${date} fällig.`
        : lang === "fr"
          ? `Votre 2e dose pour une protection complète est due depuis le ${date}.`
          : `Your 2nd dose for full protection has been due since ${date}.`;
    case "herpes_zoster.dose2_on":
    case "herpes_zoster.immunodeficient.dose2_on":
      return lang === "de"
        ? `1. Dosis erhalten — 2. Dosis geplant ab ${date}.`
        : lang === "fr"
          ? `1re dose reçue — 2e dose prévue dès le ${date}.`
          : `1st dose received — 2nd dose planned from ${date}.`;
    case "herpes_zoster.complete":
    case "herpes_zoster.immunodeficient.complete":
      return lang === "de"
        ? "Vollständig geimpft (2 Dosen erhalten)."
        : lang === "fr"
          ? "Vaccination complète (2 doses reçues)."
          : "Fully vaccinated (2 doses completed).";
    case "herpes_zoster.wait_after_live":
      return lang === "de"
        ? `Nach früherer Lebendimpfung empfohlen ab ${date}.`
        : lang === "fr"
          ? `Recommandé dès le ${date} après l'ancien vaccin vivant.`
          : `Recommended from ${date} after earlier live vaccine.`;
    case "herpes_zoster.not_yet_recommended":
      return lang === "de"
        ? `Empfohlen ab ${ageFrom} Jahren${from ? ` (ab ${from})` : ""}.`
        : lang === "fr"
          ? `Recommandé dès ${ageFrom} ans${from ? ` (dès le ${from})` : ""}.`
          : `Recommended from age ${ageFrom}${from ? ` (from ${from})` : ""}.`;

    // Diphtheria-Tetanus
    case "dt.booster_due":
      return lang === "de"
        ? `Ihre Auffrischimpfung gegen Diphtherie und Tetanus ist seit dem ${dueSince} fällig.`
        : lang === "fr"
          ? `Votre rappel contre la diphtérie et le tétanos est dû depuis le ${dueSince}.`
          : `Your diphtheria-tetanus booster has been due since ${dueSince}.`;
    case "dt.protected_until":
      return lang === "de"
        ? `Geschützt — nächste Auffrischimpfung ab ${next}.`
        : lang === "fr"
          ? `Protégé(e) — prochain rappel dès le ${next}.`
          : `Protected — next booster due from ${next}.`;
    case "dt.basic_incomplete":
      return lang === "de"
        ? `Grundimmunisierung unvollständig (${received} von ${required} Dosen dokumentiert) — Nachholimpfung nötig.`
        : lang === "fr"
          ? `Vaccination de base incomplète (${received} sur ${required} doses documentées) — rattrapage nécessaire.`
          : `Basic series incomplete (${received} of ${required} doses documented) — catch-up needed.`;
    case "dt.no_documented_dose":
      return lang === "de"
        ? "Keine dokumentierte Dosis gefunden — Grundimmunisierung mit Arzt besprechen."
        : lang === "fr"
          ? "Aucune dose documentée — vaccination de base à discuter avec votre médecin."
          : "No documented dose found — discuss basic series with your doctor.";

    // Pertussis
    case "pertussis.due_at_25":
      return lang === "de"
        ? "Einmalige Auffrischung im Alter von 25 Jahren empfohlen."
        : lang === "fr"
          ? "Rappel unique recommandé à l'âge de 25 ans."
          : "One-time adult booster recommended at age 25.";
    case "pertussis.infant_contact_due":
      return lang === "de"
        ? "Empfohlen wegen regelmässigem Kontakt mit Säuglingen unter 6 Monaten."
        : lang === "fr"
          ? "Recommandé en raison de contacts réguliers avec des nourrissons de moins de 6 mois."
          : "Recommended due to regular contact with babies under 6 months old.";
    case "pertussis.infant_contact_protected":
      return lang === "de"
        ? `Geschützt bis ${next}.`
        : lang === "fr"
          ? `Protégé(e) jusqu'au ${next}.`
          : `Protected until ${next}.`;
    case "pertussis.done_at_25":
      return lang === "de"
        ? `Erwachsenen-Auffrischung bereits erhalten (${date}).`
        : lang === "fr"
          ? `Rappel adulte déjà reçu (${date}).`
          : `Adult booster already received (${date}).`;
    case "pertussis.wait_after_tetanus":
      return lang === "de"
        ? `Mindestabstand nach letzter Tetanus-Impfung — möglich ab ${date}.`
        : lang === "fr"
          ? `Intervalle minimal après le dernier tétanos — possible dès le ${date}.`
          : `Minimum interval after last tetanus dose — possible from ${date}.`;
    case "pertussis.at_25":
    case "pertussis.not_recommended_from_26":
      return lang === "de"
        ? "Derzeit keine reguläre Auffrischung empfohlen."
        : lang === "fr"
          ? "Pas de rappel régulier recommandé actuellement."
          : "No routine booster currently recommended.";

    // Pneumococcal
    case "pneumococcal.one_dose_age":
      return lang === "de"
        ? "Ab 65 Jahren wird eine einmalige Pneumokokken-Impfung empfohlen."
        : lang === "fr"
          ? "Une dose unique contre les pneumocoques est recommandée dès 65 ans."
          : "A single pneumococcal dose is recommended from age 65.";
    case "pneumococcal.one_dose_risk":
      return lang === "de"
        ? "Aufgrund Ihrer gesundheitlichen Situation wird eine einmalige Impfung empfohlen."
        : lang === "fr"
          ? "Une dose unique est recommandée en raison de votre situation de santé."
          : "A single dose is recommended due to your health risk profile.";
    case "pneumococcal.higher_valent_due":
      return lang === "de"
        ? "Nach einer früheren Pneumokokken-Impfung wird eine aktualisierte Einmaldosis empfohlen."
        : lang === "fr"
          ? "Après une ancienne vaccination, une dose unique actualisée est recommandée."
          : "An updated single dose is recommended following your earlier pneumococcal vaccination.";
    case "pneumococcal.wait":
      return lang === "de"
        ? `Aktualisierte Impfung frühestens ab ${date} möglich.`
        : lang === "fr"
          ? `Dose actualisée possible au plus tôt dès le ${date}.`
          : `Updated dose possible earliest from ${date}.`;
    case "pneumococcal.complete":
      return lang === "de"
        ? `Bereits geschützt (geimpft am ${date}).`
        : lang === "fr"
          ? `Déjà protégé(e) (vacciné(e) le ${date}).`
          : `Already protected (vaccinated on ${date}).`;
    case "pneumococcal.not_recommended":
      return lang === "de"
        ? `Ohne Risikofaktoren ab 65 Jahren empfohlen${from ? ` (ab ${from})` : ""}.`
        : lang === "fr"
          ? `Recommandé dès 65 ans sans facteur de risque${from ? ` (dès le ${from})` : ""}.`
          : `Recommended from age 65 without risk factors${from ? ` (from ${from})` : ""}.`;

    // Meningococcal
    case "men_acwy.catch_up":
    case "men_b.catch_up":
      return lang === "de"
        ? `Nachholimpfung bis zum 20. Geburtstag empfohlen${until ? ` (bis ${until})` : ""}.`
        : lang === "fr"
          ? `Rattrapage recommandé jusqu'au 20e anniversaire${until ? ` (jusqu'au ${until})` : ""}.`
          : `Catch-up vaccination recommended before age 20${until ? ` (until ${until})` : ""}.`;
    case "men_b.dose2_on":
      return lang === "de"
        ? `2. Dosis geplant ab ${date}.`
        : lang === "fr"
          ? `2e dose prévue dès le ${date}.`
          : `2nd dose planned from ${date}.`;
    case "men_acwy.complete":
    case "men_b.complete":
      return lang === "de"
        ? "Vollständig geimpft."
        : lang === "fr"
          ? "Vaccination complète."
          : "Vaccination complete.";
    case "men_acwy.not_recommended_from_20":
    case "men_b.not_recommended_from_20":
      return lang === "de"
        ? "Ab 20 Jahren ohne besonderes Risiko nicht empfohlen."
        : lang === "fr"
          ? "Non recommandé dès 20 ans sans risque particulier."
          : "Not routinely recommended from age 20 without specific risk.";

    // RSV
    case "rsv.one_dose_age":
      return lang === "de"
        ? "Ab 75 Jahren wird eine einmalige RSV-Impfung empfohlen."
        : lang === "fr"
          ? "Une dose unique contre le VRS est recommandée dès 75 ans."
          : "A single RSV dose is recommended from age 75.";
    case "rsv.one_dose_risk":
      return lang === "de"
        ? "Aufgrund Ihres erhöhten RSV-Risikos wird eine einmalige Impfung empfohlen."
        : lang === "fr"
          ? "Une dose unique est recommandée en raison d'un risque accru de VRS."
          : "A single dose is recommended due to elevated RSV risk.";
    case "rsv.single_dose_done":
      return lang === "de"
        ? `Einmalige RSV-Impfung bereits erhalten (${date}).`
        : lang === "fr"
          ? `Dose unique déjà reçue (${date}).`
          : `Single RSV dose already received (${date}).`;
    case "rsv.not_recommended":
      return lang === "de"
        ? `Ohne Risikofaktoren ab 75 Jahren empfohlen${from ? ` (ab ${from})` : ""}.`
        : lang === "fr"
          ? `Recommandé dès 75 ans sans facteur de risque${from ? ` (dès le ${from})` : ""}.`
          : `Recommended from age 75 without risk factors${from ? ` (from ${from})` : ""}.`;

    case "status.no_record":
      return lang === "de"
        ? "Kein Impfausweis vorhanden — bitte mit Ärztin / Arzt klären."
        : lang === "fr"
          ? "Aucun carnet de vaccination — à clarifier avec votre médecin."
          : "No vaccination record — please clarify with your doctor.";

    default:
      return lang === "de"
        ? "Bitte gemeinsam in der Apotheke besprechen."
        : lang === "fr"
          ? "À discuter ensemble en pharmacie."
          : "Please review together with your pharmacist.";
  }
}

export function formatPatientNote(key: string, lang: PatientLanguage): string | null {
  switch (key) {
    case "check.zoster_active_episode_healed":
      return lang === "de"
        ? "Nur impfen, wenn eine allfällige akute Gürtelrose vollständig abgeheilt ist."
        : lang === "fr"
          ? "À faire uniquement une fois tout épisode actif de zona complètement guéri."
          : "Only vaccinate once any active shingles episode has fully healed.";
    case "warn.rsv_timing":
      return lang === "de"
        ? "Idealer Zeitpunkt ist jeweils im Oktober oder November (vor der RSV-Saison)."
        : lang === "fr"
          ? "Période idéale : octobre ou novembre (avant la saison du VRS)."
          : "Ideal timing is October or November (ahead of RSV season).";
    case "warn.no_plain_dt_vaccine":
      return lang === "de"
        ? "Da derzeit kein reiner dT-Impfstoff verfügbar ist, wird meist ein Kombinationsimpfstoff (dTpa / dT-IPV) verwendet."
        : lang === "fr"
          ? "En l'absence de vaccin dT seul, on utilise généralement un vaccin combiné (dTpa / dT-IPV)."
          : "As no plain dT vaccine is currently available, a combination vaccine (dTpa / dT-IPV) is typically used.";
    case "warn.one_injection_dtpa":
      return lang === "de"
        ? "Wird als Kombinationsimpfung (Diphtherie, Tetanus, Keuchhusten) in einer Spritze verabreicht."
        : lang === "fr"
          ? "Administré en une seule injection combinée (diphtérie, tétanos, coqueluche)."
          : "Given as a single combined injection (diphtheria, tetanus, whooping cough).";
    default:
      return null;
  }
}
