# Expected booklet outputs (Maxi)

One file per booklet: `B1.json` … `B5.json`. Each one holds what a careful human reads from the photos, written by hand, never by the reader under test.

```json
{
  "booklet": "B1",
  "canton_of_pharmacy": "ZH",
  "page1": { "birth_date": "1992-03-14", "postcode": "8003", "allergies_raw": null, "remarks_raw": null },
  "entries": [ { "...": "Entry format from FORMATS.md, confirmed_by_pharmacist: true" } ],
  "needs_review": ["B1-p4-r3"],
  "expected": { "tbe": { "status": "booster_due" } }
}
```

Mark every entry you could not read with certainty as `needs_review`. Getting those right counts as much as the clear ones.

The photos stay in `GSK_Data_Pack/03_Vaccination_booklets/` on your own machine and are never committed.
