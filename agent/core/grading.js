// Student ranking & competition position according to skill "student-grading-rules" (Soft Development ABK).
// Pure ESM — shared between Agent (Node.js) and Web UI (browser).
import { mergeSort } from './algorithms.js';

/** Safe half-up rounding: roundHalfUp(7.495, 2) === 7.5 */
export function roundHalfUp(x, decimals = 2) {
  if (!Number.isFinite(x)) return NaN;
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  if (ax < 1e-6) return 0;
  return sign * Number(`${Math.round(Number(`${ax}e${decimals}`))}e-${decimals}`);
}

/**
 * Classify marks into one of the 5 ABK Student Ranking tiers:
 *   [0 - 5.0)    Fail
 *   [5.0 - 6.5)  Medium
 *   [6.5 - 7.5)  Good
 *   [7.5 - 9.0)  Very Good
 *   [9.0 - 10.0] Excellent
 */
export function classifyMarks(marks, gradingCfg) {
  if (typeof marks !== 'number' || !Number.isFinite(marks)) return null;
  const { min, max } = gradingCfg.marks;
  if (marks < min || marks > max) return null;

  for (const tier of gradingCfg.rankingTable) {
    const geMin = marks >= tier.min;
    const ltOrLeMax = tier.inclusiveMax ? marks <= tier.max : marks < tier.max;
    if (geMin && ltOrLeMax) return tier.label;
  }
  return null;
}

export function compareId(a, b) {
  const sa = String(a ?? '');
  const sb = String(b ?? '');
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

/** Deterministic comparator: marks descending, tie-broken by id ascending. */
export function compareForRanking(a, b) {
  const ma = typeof a.marks === 'number' && Number.isFinite(a.marks) ? a.marks : -Infinity;
  const mb = typeof b.marks === 'number' && Number.isFinite(b.marks) ? b.marks : -Infinity;
  if (mb !== ma) return mb - ma;
  return compareId(a.id, b.id);
}

/** Standard competition ranking: 1, 2, 2, 4 */
export function assignPositions(sorted, gradingCfg) {
  const { min, max } = gradingCfg.marks;
  let prev = null;
  return sorted.map((s, i) => {
    let position = null;
    if (typeof s.marks === 'number' && Number.isFinite(s.marks) && s.marks >= min && s.marks <= max) {
      position = prev && prev.marks === s.marks ? prev.position : i + 1;
      prev = { marks: s.marks, position };
    }
    return { ...s, position };
  });
}

export function toPublicRecord(s) {
  return {
    id: s.id,
    name: s.name,
    marks: s.marks ?? null,
    ranking: s.ranking ?? null,
    position: s.position ?? null,
  };
}

/** Full ranking pipeline using Merge Sort (O(n log n), stable). */
export function computeAll(students, gradingCfg) {
  const decimals = gradingCfg.marks.decimals;
  const { min, max } = gradingCfg.marks;
  const classified = students.map((s) => {
    const valid = typeof s.marks === 'number' && Number.isFinite(s.marks) && s.marks >= min && s.marks <= max;
    const marks = valid ? roundHalfUp(s.marks, decimals) : s.marks;
    return { ...s, marks, ranking: valid ? classifyMarks(marks, gradingCfg) : null };
  });
  const { result: sorted } = mergeSort(classified, compareForRanking);
  return assignPositions(sorted, gradingCfg).map(toPublicRecord);
}
