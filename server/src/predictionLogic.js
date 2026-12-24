// Single source of truth for buckets and scoring (used by the DB layer and unit tests).
export const BUCKETS = ['0-5', '6-10', '11+'];
export const POINTS_EXACT = 10;
export const POINTS_ADJACENT = 3;

export function bucketOf(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/** 10 for the right bucket, 3 for a neighbouring bucket, otherwise 0. */
export function scorePrediction(predicted, actualRuns) {
  const a = BUCKETS.indexOf(bucketOf(actualRuns));
  const p = BUCKETS.indexOf(predicted);
  if (p < 0) return 0;
  if (p === a) return POINTS_EXACT;
  if (Math.abs(p - a) === 1) return POINTS_ADJACENT;
  return 0;
}
