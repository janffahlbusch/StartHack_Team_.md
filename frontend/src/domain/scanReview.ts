/**
 * Which exclusion action a scanned row offers during booklet review. Excluding is reversible and
 * keeps the row out of the doses passed on. An unclear vaccine is offered as "not a vaccination";
 * any other flagged scanned row, or one whose details are open, can be left uncounted.
 */
export function scanExclusion(row: {
  scanned: boolean;
  editing: boolean;
  vaccineUnclear: boolean;
  needsReview: boolean;
  detailsToggled: boolean;
}): 'notVaccination' | 'exclude' | null {
  if (!row.scanned) return null;
  if (row.vaccineUnclear) return 'notVaccination';
  // Edit mode already offers Delete in the details panel.
  if (row.editing) return null;
  return row.needsReview || row.detailsToggled ? 'exclude' : null;
}
