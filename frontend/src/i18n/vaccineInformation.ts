import type { Target } from '../../../src/engine/types';
import type { Lang } from '../types';

export const INFORMATION_COPY = {
  en: { title: 'Vaccine information', back: 'Back', protection: 'What vaccination protects against', publisher: 'Federal Office of Public Health' },
  de: { title: 'Informationen zur Impfung', back: 'Zurück', protection: 'Wovor die Impfung schützt', publisher: 'Bundesamt für Gesundheit' },
  fr: { title: 'Informations sur le vaccin', back: 'Retour', protection: 'La protection apportée par le vaccin', publisher: 'Office fédéral de la santé publique' },
  it: { title: 'Informazioni sul vaccino', back: 'Indietro', protection: 'Da cosa protegge la vaccinazione', publisher: 'Ufficio federale della sanità pubblica' },
} satisfies Record<Lang, { title: string; back: string; protection: string; publisher: string }>;

type VaccineInformation = Record<Lang, [overview: string, protection: string]> & {
  sources: string[];
};

export const VACCINE_INFORMATION: Record<Target, VaccineInformation> = {
  influenza: {
    sources: ['/en/seasonal-flu-influenza'],
    en: ['Seasonal flu is a respiratory infection that circulates mainly in winter.', 'Flu can bring on fever, cough and muscle aches. Vaccination reduces the risk of influenza and complications such as pneumonia.'],
    de: ['Die saisonale Grippe ist eine Atemwegsinfektion, die vor allem im Winter auftritt.', 'Grippe kann Fieber, Husten und Muskelschmerzen auslösen. Die Impfung verringert das Risiko einer Grippeerkrankung und von Komplikationen wie einer Lungenentzündung.'],
    fr: ['La grippe saisonnière est une infection respiratoire qui circule surtout en hiver.', 'La grippe peut provoquer de la fièvre, de la toux et des douleurs musculaires. La vaccination réduit le risque de grippe et de complications comme la pneumonie.'],
    it: ['L’influenza stagionale è un’infezione respiratoria che circola soprattutto in inverno.', 'L’influenza può causare febbre, tosse e dolori muscolari. La vaccinazione riduce il rischio di influenza e di complicazioni come la polmonite.'],
  },
  covid_19: {
    sources: ['/en/covid-19-en'],
    en: ['COVID-19 is an infection caused by the SARS-CoV-2 coronavirus.', 'The virus spreads mainly through particles released when people breathe, speak or cough. Vaccination improves protection against severe COVID-19 and its complications.'],
    de: ['COVID-19 ist eine Infektionskrankheit, die durch das Coronavirus SARS-CoV-2 verursacht wird.', 'Das Virus verbreitet sich hauptsächlich über Partikel, die beim Atmen, Sprechen oder Husten freigesetzt werden. Die Impfung verbessert den Schutz vor schweren Verläufen und Komplikationen.'],
    fr: ['Le COVID-19 est une infection causée par le coronavirus SARS-CoV-2.', 'Le virus se transmet surtout par des particules émises en respirant, en parlant ou en toussant. La vaccination renforce la protection contre les formes graves et leurs complications.'],
    it: ['La COVID-19 è un’infezione causata dal coronavirus SARS-CoV-2.', 'Il virus si trasmette soprattutto attraverso particelle emesse respirando, parlando o tossendo. La vaccinazione migliora la protezione dalle forme gravi e dalle loro complicazioni.'],
  },
  tbe: {
    sources: ['/en/tick-borne-encephalitis-tbe'],
    en: ['Tick-borne encephalitis (TBE) is a viral infection spread by infected ticks.', 'TBE can affect the brain and nervous system. Vaccination protects against TBE. Covering exposed skin and using tick repellent help prevent bites that can also transmit other infections.'],
    de: ['Die Frühsommer-Meningoenzephalitis (FSME) ist eine Virusinfektion, die durch infizierte Zecken übertragen wird.', 'FSME kann das Gehirn und das Nervensystem betreffen. Die Impfung schützt vor FSME. Bedeckende Kleidung und Zeckenschutzmittel helfen, Stiche zu vermeiden, die auch andere Infektionen übertragen können.'],
    fr: ['L’encéphalite à tiques est une infection virale transmise par des tiques infectées.', 'Elle peut toucher le cerveau et le système nerveux. Le vaccin protège contre l’encéphalite à tiques. Les vêtements couvrants et les répulsifs aident à éviter les piqûres, qui peuvent aussi transmettre d’autres infections.'],
    it: ['L’encefalite da zecche è un’infezione virale trasmessa da zecche infette.', 'Può colpire il cervello e il sistema nervoso. Il vaccino protegge dall’encefalite da zecche. Indumenti coprenti e repellenti aiutano a evitare le punture, che possono trasmettere anche altre infezioni.'],
  },
  herpes_zoster: {
    sources: ['/en/chickenpox-shingles'],
    en: ['Shingles occurs when the virus that causes chickenpox becomes active again.', 'Shingles can cause a painful, blistering rash. In some people nerve pain continues after the rash heals. Vaccination lowers the risk of developing shingles.'],
    de: ['Gürtelrose entsteht, wenn das Windpockenvirus im Körper wieder aktiv wird.', 'Gürtelrose kann einen schmerzhaften Ausschlag mit Bläschen auslösen. Bei manchen Menschen bleiben Nervenschmerzen nach dem Abheilen bestehen. Die Impfung senkt das Risiko einer Gürtelrose.'],
    fr: ['Le zona survient lorsque le virus de la varicelle se réactive.', 'Le zona peut provoquer une éruption douloureuse avec des vésicules. Chez certaines personnes, des douleurs nerveuses persistent après la guérison de l’éruption. La vaccination réduit le risque de zona.'],
    it: ['L’herpes zoster si manifesta quando il virus della varicella si riattiva.', 'Può provocare un’eruzione dolorosa con vescicole. In alcune persone il dolore ai nervi persiste dopo la guarigione dell’eruzione. La vaccinazione riduce il rischio di herpes zoster.'],
  },
  dt: {
    sources: ['/en/diphtheria', '/de/tetanus-starrkrampf'],
    en: ['The dT vaccine combines protection against diphtheria and tetanus.', 'Diphtheria can affect the throat and make breathing difficult. Tetanus can develop after bacteria enter a wound and can cause painful muscle spasms.'],
    de: ['Der dT-Impfstoff schützt vor Diphtherie und Tetanus.', 'Diphtherie kann den Rachen befallen und das Atmen erschweren. Tetanus kann entstehen, wenn Bakterien in eine Wunde gelangen, und schmerzhafte Muskelkrämpfe verursachen.'],
    fr: ['Le vaccin dT protège contre la diphtérie et le tétanos.', 'La diphtérie peut toucher la gorge et gêner la respiration. Le tétanos peut se développer lorsque des bactéries pénètrent dans une plaie et provoquer des spasmes musculaires douloureux.'],
    it: ['Il vaccino dT protegge dalla difterite e dal tetano.', 'La difterite può colpire la gola e rendere difficile la respirazione. Il tetano può svilupparsi quando i batteri penetrano in una ferita e causare spasmi muscolari dolorosi.'],
  },
  pertussis: {
    sources: ['/de/keuchhusten-pertussis', '/en/diphtheria', '/de/tetanus-starrkrampf'],
    en: ['The dTpa vaccine combines protection against diphtheria, tetanus and whooping cough (pertussis).', 'Whooping cough is a contagious bacterial infection that can cause prolonged coughing fits. It can be especially serious in babies.'],
    de: ['Der dTpa-Impfstoff schützt vor Diphtherie, Tetanus und Keuchhusten (Pertussis).', 'Keuchhusten ist eine ansteckende bakterielle Infektion, die längere Hustenanfälle verursachen kann. Bei Säuglingen kann sie besonders schwer verlaufen.'],
    fr: ['Le vaccin dTpa protège contre la diphtérie, le tétanos et la coqueluche.', 'La coqueluche est une infection bactérienne contagieuse qui peut provoquer des quintes de toux prolongées. Elle peut être particulièrement grave chez les nourrissons.'],
    it: ['Il vaccino dTpa protegge dalla difterite, dal tetano e dalla pertosse.', 'La pertosse è un’infezione batterica contagiosa che può causare attacchi di tosse prolungati. Può essere particolarmente grave nei lattanti.'],
  },
  pneumococcal: {
    sources: ['/en/pneumococcal-disease'],
    en: ['Pneumococci are bacteria that can cause pneumonia and other serious infections.', 'The bacteria can also enter the bloodstream or cause meningitis. Pneumococcal vaccines help protect against serious disease caused by the types of bacteria they cover.'],
    de: ['Pneumokokken sind Bakterien, die Lungenentzündungen und andere schwere Infektionen verursachen können.', 'Die Bakterien können auch in die Blutbahn gelangen oder eine Hirnhautentzündung auslösen. Pneumokokkenimpfstoffe helfen, vor schweren Erkrankungen durch die jeweils abgedeckten Bakterientypen zu schützen.'],
    fr: ['Les pneumocoques sont des bactéries qui peuvent provoquer une pneumonie et d’autres infections graves.', 'Ils peuvent aussi passer dans le sang ou provoquer une méningite. Les vaccins aident à prévenir les formes graves dues aux types de pneumocoques qu’ils couvrent.'],
    it: ['Gli pneumococchi sono batteri che possono causare polmonite e altre infezioni gravi.', 'Possono anche entrare nel sangue o causare meningite. I vaccini aiutano a prevenire malattie gravi dovute ai tipi di pneumococco che coprono.'],
  },
  men_acwy: {
    sources: ['/en/meningococcal-disease'],
    en: ['The MenACWY vaccine targets four groups of meningococcal bacteria.', 'Meningococci can cause meningitis or a serious bloodstream infection. MenACWY helps protect against invasive disease caused by groups A, C, W and Y.'],
    de: ['Der MenACWY-Impfstoff richtet sich gegen vier Gruppen von Meningokokken.', 'Meningokokken können Hirnhautentzündungen oder schwere Blutstrominfektionen verursachen. MenACWY hilft, vor invasiven Erkrankungen durch die Gruppen A, C, W und Y zu schützen.'],
    fr: ['Le vaccin MenACWY cible quatre groupes de méningocoques.', 'Les méningocoques peuvent provoquer une méningite ou une infection grave du sang. Le vaccin MenACWY aide à protéger contre les infections invasives dues aux groupes A, C, W et Y.'],
    it: ['Il vaccino MenACWY agisce contro quattro gruppi di meningococchi.', 'I meningococchi possono causare meningite o una grave infezione del sangue. MenACWY aiuta a proteggere dalle infezioni invasive provocate dai gruppi A, C, W e Y.'],
  },
  men_b: {
    sources: ['/en/meningococcal-disease'],
    en: ['The MenB vaccine targets group B meningococcal bacteria.', 'Group B meningococci can cause meningitis or a serious bloodstream infection. MenB helps protect against invasive disease caused by this group.'],
    de: ['Der MenB-Impfstoff richtet sich gegen Meningokokken der Gruppe B.', 'Meningokokken der Gruppe B können Hirnhautentzündungen oder schwere Blutstrominfektionen verursachen. MenB hilft, vor invasiven Erkrankungen durch diese Gruppe zu schützen.'],
    fr: ['Le vaccin MenB cible les méningocoques du groupe B.', 'Les méningocoques du groupe B peuvent provoquer une méningite ou une infection grave du sang. Le vaccin MenB aide à protéger contre les infections invasives dues à ce groupe.'],
    it: ['Il vaccino MenB agisce contro i meningococchi del gruppo B.', 'I meningococchi del gruppo B possono causare meningite o una grave infezione del sangue. MenB aiuta a proteggere dalle infezioni invasive provocate da questo gruppo.'],
  },
  rsv: {
    sources: ['/en/respiratory-syncytial-virus-rsv'],
    en: ['Respiratory syncytial virus (RSV) is a common cause of respiratory infections.', 'RSV can cause cold-like symptoms and can also affect the smaller airways. Vaccines are available to protect against RSV disease, including an option during pregnancy to protect the newborn.'],
    de: ['Das Respiratorische Synzytial-Virus (RSV) ist eine häufige Ursache von Atemwegsinfektionen.', 'RSV kann Erkältungssymptome auslösen und auch die kleinen Atemwege betreffen. Es gibt Impfstoffe zum Schutz vor RSV-Erkrankungen und eine Impfmöglichkeit in der Schwangerschaft zum Schutz des Neugeborenen.'],
    fr: ['Le virus respiratoire syncytial (VRS) est une cause fréquente d’infections respiratoires.', 'Le VRS peut provoquer des symptômes de rhume et toucher les petites voies respiratoires. Des vaccins existent, dont une option pendant la grossesse pour protéger le nouveau-né.'],
    it: ['Il virus respiratorio sinciziale (RSV) è una causa frequente di infezioni respiratorie.', 'L’RSV può provocare sintomi simili al raffreddore e colpire anche le vie aeree più piccole. Sono disponibili vaccini, tra cui un’opzione durante la gravidanza per proteggere il neonato.'],
  },
};
