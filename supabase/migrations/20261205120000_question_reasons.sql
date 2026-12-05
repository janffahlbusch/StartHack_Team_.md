-- "Why this question?" texts for the Vaccine Navigator. One row per question field and language.
-- `field` is the frontend ParamId, which is also the engine's input path (`birth_date`,
-- `conditions.tbe_exposure`), so basics and engine follow-ups share one row per field.
-- Copy only: no patient data. Public read, write via dashboard / service role only.

create table if not exists public.question_reasons (
  field      text        not null,
  lang       text        not null check (lang in ('en', 'de', 'fr', 'it')),
  reason     text        not null check (length(reason) between 1 and 400),
  updated_at timestamptz not null default now(),
  primary key (field, lang)
);

alter table public.question_reasons enable row level security;

drop policy if exists "question reasons are readable by everyone" on public.question_reasons;
create policy "question reasons are readable by everyone"
  on public.question_reasons for select
  to anon, authenticated
  using (true);

grant select on public.question_reasons to anon, authenticated;
revoke insert, update, delete, truncate on public.question_reasons from anon, authenticated;

insert into public.question_reasons (field, lang, reason) values
-- Basics: asked for every patient
('birth_date', 'en', 'Age decides almost every recommendation, the canton’s minimum age for pharmacy vaccination and OKP coverage from 16.'),
('birth_date', 'de', 'Das Alter entscheidet über fast jede Empfehlung, über das kantonale Mindestalter für Impfungen in der Apotheke und über die OKP-Übernahme ab 16.'),
('birth_date', 'fr', 'L’âge détermine presque toutes les recommandations, l’âge minimal cantonal pour la vaccination en pharmacie et la prise en charge par l’AOS dès 16 ans.'),
('birth_date', 'it', 'L’età determina quasi tutte le raccomandazioni, l’età minima cantonale per la vaccinazione in farmacia e la copertura AOMS dai 16 anni.'),

('visit_reason', 'en', 'An injury calls for a tetanus check (post-exposure). Work and travel open other indications.'),
('visit_reason', 'de', 'Eine Verletzung verlangt eine Tetanus-Kontrolle (postexpositionell). Beruf und Reise eröffnen weitere Indikationen.'),
('visit_reason', 'fr', 'Une blessure demande un contrôle du tétanos (post-exposition). Le travail et le voyage ouvrent d’autres indications.'),
('visit_reason', 'it', 'Una ferita richiede un controllo del tetano (post-esposizione). Lavoro e viaggio aprono altre indicazioni.'),

('history_known', 'en', 'Without a record the vaccination status is unknown, and OKP then needs a medical order for pharmacy vaccination.'),
('history_known', 'de', 'Ohne Impfausweis ist der Impfstatus unbekannt; die OKP verlangt dann für die Impfung in der Apotheke eine ärztliche Verordnung.'),
('history_known', 'fr', 'Sans carnet, le statut vaccinal est inconnu ; l’AOS exige alors une ordonnance médicale pour la vaccination en pharmacie.'),
('history_known', 'it', 'Senza libretto lo stato vaccinale è sconosciuto; l’AOMS richiede allora una prescrizione medica per la vaccinazione in farmacia.'),

('risk_screen', 'en', 'Pregnancy, autoimmune disease and known allergies decide which vaccines a pharmacy may give.'),
('risk_screen', 'de', 'Schwangerschaft, Autoimmunerkrankungen und bekannte Allergien entscheiden, welche Impfungen die Apotheke geben darf.'),
('risk_screen', 'fr', 'La grossesse, les maladies auto-immunes et les allergies connues déterminent les vaccins qu’une pharmacie peut administrer.'),
('risk_screen', 'it', 'Gravidanza, malattie autoimmuni e allergie note determinano quali vaccini può somministrare la farmacia.'),

('risk_groups', 'en', 'Risk groups decide which vaccinations are recommended and paid by OKP.'),
('risk_groups', 'de', 'Risikogruppen entscheiden, welche Impfungen empfohlen sind und von der OKP bezahlt werden.'),
('risk_groups', 'fr', 'Les groupes à risque déterminent les vaccinations recommandées et prises en charge par l’AOS.'),
('risk_groups', 'it', 'I gruppi a rischio determinano quali vaccinazioni sono raccomandate e pagate dall’AOMS.'),

-- Follow-up questions asked by the rule engine
('conditions.pregnant', 'en', 'Pregnancy changes which vaccines are recommended and whether a pharmacy may give them.'),
('conditions.pregnant', 'de', 'Eine Schwangerschaft ändert, welche Impfungen empfohlen sind und ob die Apotheke sie geben darf.'),
('conditions.pregnant', 'fr', 'La grossesse modifie les vaccins recommandés et la possibilité de les administrer en pharmacie.'),
('conditions.pregnant', 'it', 'La gravidanza cambia quali vaccini sono raccomandati e se la farmacia può somministrarli.'),

('conditions.immunodeficient', 'en', 'Immunodeficiency changes indications and requires a medical order for OKP.'),
('conditions.immunodeficient', 'de', 'Eine Immunschwäche ändert die Indikationen und verlangt für die OKP eine ärztliche Verordnung.'),
('conditions.immunodeficient', 'fr', 'Une immunodéficience modifie les indications et exige une ordonnance médicale pour l’AOS.'),
('conditions.immunodeficient', 'it', 'Un’immunodeficienza cambia le indicazioni e richiede una prescrizione medica per l’AOMS.'),

('conditions.autoimmune', 'en', 'The canton’s conditions decide whether a pharmacy may vaccinate a person with an autoimmune disease.'),
('conditions.autoimmune', 'de', 'Die kantonalen Bedingungen entscheiden, ob die Apotheke eine Person mit Autoimmunerkrankung impfen darf.'),
('conditions.autoimmune', 'fr', 'Les conditions cantonales déterminent si une pharmacie peut vacciner une personne atteinte d’une maladie auto-immune.'),
('conditions.autoimmune', 'it', 'Le condizioni cantonali determinano se la farmacia può vaccinare una persona con una malattia autoimmune.'),

('conditions.contraindication_or_allergy_noted', 'en', 'A known allergy or an earlier severe reaction can rule out a vaccine and must be checked before vaccinating.'),
('conditions.contraindication_or_allergy_noted', 'de', 'Eine bekannte Allergie oder eine frühere schwere Reaktion kann eine Impfung ausschliessen und muss vorher geprüft werden.'),
('conditions.contraindication_or_allergy_noted', 'fr', 'Une allergie connue ou une réaction grave antérieure peut exclure un vaccin et doit être vérifiée avant la vaccination.'),
('conditions.contraindication_or_allergy_noted', 'it', 'Un’allergia nota o una reazione grave precedente può escludere un vaccino e va verificata prima della vaccinazione.'),

('conditions.post_exposure', 'en', 'After an injury, tetanus protection is checked and a booster may be due earlier than usual.'),
('conditions.post_exposure', 'de', 'Nach einer Verletzung wird der Tetanusschutz geprüft; eine Auffrischung kann früher als sonst fällig sein.'),
('conditions.post_exposure', 'fr', 'Après une blessure, la protection contre le tétanos est vérifiée et un rappel peut être dû plus tôt que d’habitude.'),
('conditions.post_exposure', 'it', 'Dopo una ferita si verifica la protezione antitetanica; un richiamo può essere dovuto prima del solito.'),

('conditions.healthy_for_pharmacy', 'en', 'The canton allows pharmacy vaccination only for people who meet its conditions for healthy persons.'),
('conditions.healthy_for_pharmacy', 'de', 'Der Kanton erlaubt die Impfung in der Apotheke nur für Personen, die seine Bedingungen für Gesunde erfüllen.'),
('conditions.healthy_for_pharmacy', 'fr', 'Le canton n’autorise la vaccination en pharmacie que pour les personnes qui remplissent ses conditions pour personnes en bonne santé.'),
('conditions.healthy_for_pharmacy', 'it', 'Il cantone consente la vaccinazione in farmacia solo alle persone che soddisfano le sue condizioni per persone sane.'),

('conditions.tbe_series_verified', 'en', 'The TBE booster depends on the product’s schedule, so the earlier series must be checked against it.'),
('conditions.tbe_series_verified', 'de', 'Die FSME-Auffrischung hängt vom Impfschema des Produkts ab; die bisherige Serie muss daran geprüft werden.'),
('conditions.tbe_series_verified', 'fr', 'Le rappel contre l’encéphalite à tiques dépend du schéma du produit ; la série antérieure doit être vérifiée en conséquence.'),
('conditions.tbe_series_verified', 'it', 'Il richiamo contro l’encefalite da zecche dipende dallo schema del prodotto; la serie precedente va verificata di conseguenza.'),

('conditions.tbe_exposure', 'en', 'TBE vaccination depends on exposure to ticks.'),
('conditions.tbe_exposure', 'de', 'Die FSME-Impfung hängt davon ab, ob die Person Zecken ausgesetzt ist.'),
('conditions.tbe_exposure', 'fr', 'La vaccination contre l’encéphalite à tiques dépend de l’exposition aux tiques.'),
('conditions.tbe_exposure', 'it', 'La vaccinazione contro l’encefalite da zecche dipende dall’esposizione alle zecche.'),

('conditions.work_or_travel', 'en', 'Work or travel can create an indication, and OKP does not pay for vaccinations needed only for work or travel.'),
('conditions.work_or_travel', 'de', 'Beruf oder Reise können eine Indikation begründen; Impfungen nur für Beruf oder Reise bezahlt die OKP nicht.'),
('conditions.work_or_travel', 'fr', 'Le travail ou le voyage peuvent créer une indication ; l’AOS ne prend pas en charge les vaccins nécessaires uniquement pour le travail ou le voyage.'),
('conditions.work_or_travel', 'it', 'Lavoro o viaggio possono creare un’indicazione; l’AOMS non paga le vaccinazioni necessarie solo per lavoro o viaggio.'),

('conditions.covid_infection_date', 'en', 'A recent infection counts like a dose and postpones the COVID-19 vaccination.'),
('conditions.covid_infection_date', 'de', 'Eine kürzliche Infektion zählt wie eine Dosis und verschiebt die COVID-19-Impfung.'),
('conditions.covid_infection_date', 'fr', 'Une infection récente compte comme une dose et repousse la vaccination contre le COVID-19.'),
('conditions.covid_infection_date', 'it', 'Un’infezione recente conta come una dose e rimanda la vaccinazione contro il COVID-19.'),

('conditions.risk_conditions', 'en', 'Close contact with infants or risk persons, living in a nursing home or working in health care can make influenza or pertussis vaccination recommended.'),
('conditions.risk_conditions', 'de', 'Enger Kontakt mit Säuglingen oder Risikopersonen, Wohnen im Pflegeheim oder Arbeit im Gesundheitswesen machen die Grippe- oder Keuchhustenimpfung empfehlenswert.'),
('conditions.risk_conditions', 'fr', 'Un contact étroit avec des nourrissons ou des personnes à risque, la vie en EMS ou le travail dans la santé peuvent rendre recommandée la vaccination contre la grippe ou la coqueluche.'),
('conditions.risk_conditions', 'it', 'Il contatto stretto con lattanti o persone a rischio, la vita in casa di cura o il lavoro sanitario possono rendere raccomandata la vaccinazione contro l’influenza o la pertosse.'),

('conditions.indications.influenza_risk', 'en', 'A chronic condition on the risk list makes influenza vaccination recommended and paid by OKP.'),
('conditions.indications.influenza_risk', 'de', 'Mit einer chronischen Erkrankung auf der Risikoliste ist die Grippeimpfung empfohlen und wird von der OKP bezahlt.'),
('conditions.indications.influenza_risk', 'fr', 'Une maladie chronique de la liste des risques rend la vaccination contre la grippe recommandée et prise en charge par l’AOS.'),
('conditions.indications.influenza_risk', 'it', 'Una malattia cronica della lista dei rischi rende la vaccinazione antinfluenzale raccomandata e pagata dall’AOMS.'),

('conditions.indications.covid_risk', 'en', 'Belonging to a risk group decides whether COVID-19 vaccination is recommended.'),
('conditions.indications.covid_risk', 'de', 'Die Zugehörigkeit zu einer Risikogruppe entscheidet, ob die COVID-19-Impfung empfohlen ist.'),
('conditions.indications.covid_risk', 'fr', 'L’appartenance à un groupe à risque détermine si la vaccination contre le COVID-19 est recommandée.'),
('conditions.indications.covid_risk', 'it', 'L’appartenenza a un gruppo a rischio determina se la vaccinazione contro il COVID-19 è raccomandata.'),

('conditions.indications.pneumo_risk', 'en', 'Certain chronic conditions make pneumococcal vaccination recommended at any adult age.'),
('conditions.indications.pneumo_risk', 'de', 'Bestimmte chronische Erkrankungen machen die Pneumokokkenimpfung in jedem Erwachsenenalter empfehlenswert.'),
('conditions.indications.pneumo_risk', 'fr', 'Certaines maladies chroniques rendent la vaccination contre les pneumocoques recommandée à tout âge adulte.'),
('conditions.indications.pneumo_risk', 'it', 'Alcune malattie croniche rendono raccomandata la vaccinazione contro gli pneumococchi a ogni età adulta.'),

('conditions.indications.rsv_high_risk', 'en', 'From 65 to 74, RSV vaccination is recommended only with a risk condition.'),
('conditions.indications.rsv_high_risk', 'de', 'Von 65 bis 74 ist die RSV-Impfung nur bei einer Risikoerkrankung empfohlen.'),
('conditions.indications.rsv_high_risk', 'fr', 'De 65 à 74 ans, la vaccination contre le VRS n’est recommandée qu’en cas de maladie à risque.'),
('conditions.indications.rsv_high_risk', 'it', 'Dai 65 ai 74 anni la vaccinazione contro l’RSV è raccomandata solo in caso di malattia a rischio.'),

('conditions.indications.rsv_very_high_risk', 'en', 'From 18 to 64, RSV vaccination is recommended only with a very high risk condition.'),
('conditions.indications.rsv_very_high_risk', 'de', 'Von 18 bis 64 ist die RSV-Impfung nur bei sehr hohem Risiko empfohlen.'),
('conditions.indications.rsv_very_high_risk', 'fr', 'De 18 à 64 ans, la vaccination contre le VRS n’est recommandée qu’en cas de risque très élevé.'),
('conditions.indications.rsv_very_high_risk', 'it', 'Dai 18 ai 64 anni la vaccinazione contro l’RSV è raccomandata solo in caso di rischio molto elevato.'),

('conditions.indications.men_risk', 'en', 'Certain conditions and exposures make meningococcal vaccination recommended.'),
('conditions.indications.men_risk', 'de', 'Bestimmte Erkrankungen und Expositionen machen die Meningokokkenimpfung empfehlenswert.'),
('conditions.indications.men_risk', 'fr', 'Certaines maladies et expositions rendent la vaccination contre les méningocoques recommandée.'),
('conditions.indications.men_risk', 'it', 'Alcune malattie ed esposizioni rendono raccomandata la vaccinazione contro i meningococchi.')
on conflict (field, lang) do nothing;
