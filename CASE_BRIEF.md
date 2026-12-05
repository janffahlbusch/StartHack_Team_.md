# The Trusted Vaccine Navigator (GSK)
Verified against the signed-in [official case brief](https://app.hackleague.org/events/start-hack-league-zurich-2026/cases/66770bca-7234-405c-8122-7abf6a7fe8c7). This Markdown is a paraphrase and checklist, not a replacement for the source.

## Deliver all three parts
1. Pharmacy-counter assistant. Enter age, canton, relevant health conditions, and vaccination history. Ask only the follow-up questions needed and report due/not due, the relevant vaccine, whether this pharmacy can administer it or a doctor is needed, and why.
2. Patient explainer. A short, neutral, plain-language explanation a pharmacist can show or hand to the patient.
3. Booklet reader. Accept a photo or upload of a supplied fictional paper booklet. Extract dates and vaccine names, make results easy to check/correct, and show per-vaccine status: current, booster due, catch-up needed, or information missing. Judges will upload a booklet during the live demo.

## Scope and acceptance checks
- The organizer’s data-pack README and kickoff slides confirm eight required vaccine groups: influenza, COVID-19, TBE/FSME, shingles, diphtheria–tetanus–pertussis boosters (including the with/without polio distinction), pneumococcal, meningococcal, and RSV. Keep the original brief’s plain dT distinction. Reading vaccines outside these groups is optional.
- Keep national recommendation, cantonal pharmacy permission/prescription rules, and federal insurance coverage separate. The brief explicitly requires coding insurance rules alongside age thresholds, intervals and canton rules. Use the organizer's cantonal workbook for all 26 cantons and its federal reference document effective 2027-01-01; do not substitute the supplemental CSV for this.
- Use explicit, versioned and traceable rules. A language model may extract facts but must not guess the answer. Show the exact source passage, document, version and date for every answer. Include an expandable calculation for the next dose date for at least two vaccines.
- If inputs or sources are missing or conflict, say what is unknown and where the pharmacist can verify it. Recognize cases needing a doctor without diagnosing, promoting products or making broader referrals. Pharmacist retains the decision.
- German and French must yield the same result. English/Italian are optional. Target 30 seconds, maximum 60 seconds.
- Use only organizer-supplied fictional booklet data. Do not retain patient data.
- Pitch a live counter encounter rather than slides alone. Explain rule provenance and behavior on missing/conflicting inputs. Rubric: 40% accuracy/source quality, 30% safety/feasibility, 20% pharmacist usability, 10% creativity.

## Organizer materials
The local GSK_Data_Pack is the organizer's frozen dataset: README, presentation, source metadata, cantonal workbook, official reference documents and fictional booklet JPEGs. Use the workbook and versioned documents rather than unstated assumptions.
