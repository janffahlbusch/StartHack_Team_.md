# Counter test cases (Maxi)

About 10 pharmacist questions with the expected answer, one file each (`C01.json`, …). Fictional people only.

```json
{
  "id": "C01",
  "question": "Person, 55, canton ZH, wants flu and shingles today. Allowed together? Covered? Can I give it here?",
  "input": { "...": "CounterInput from FORMATS.md" },
  "expected": { "...": "status, permission, doctor_needed, insurance per vaccine, plus same_visit" },
  "variants": ["same in FR", "pregnant: true", "pharmacy_canton: VD"]
}
```

Cover at least: a changed fact, French, pregnancy (doctor needed), VD follow-up only, NE pneumococcal (cantonal text vs pharmaSuisse), dT where only dTpa is listed, RSV not covered, unknown history without a record.
