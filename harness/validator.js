// Hard validation: independent code checks against SKILL.md configs (Soft Development ABK).
// Does NOT share calculation helpers with Agent.

const ALLOWED_FIELDS = ['id', 'name', 'marks', 'ranking', 'position'];
// eslint-disable-next-line no-control-regex
const UNSAFE = /[<>"'`{}\\\u0000-\u001F\u007F]/;
const NON_RECOVERABLE = new Set(['EMPTY_LIST', 'NOT_ARRAY']);

const hasAtMostDecimals = (x, d) => Math.abs(x * 10 ** d - Math.round(x * 10 ** d)) < 1e-7;
const round2 = (x, d) => Math.round((x + 1e-9) * 10 ** d) / 10 ** d;

function expectedRanking(marks, rankingTable) {
  for (const tier of rankingTable) {
    const geMin = marks >= tier.min;
    const ltOrLeMax = tier.inclusiveMax ? marks <= tier.max : marks < tier.max;
    if (geMin && ltOrLeMax) return tier.label;
  }
  return null;
}

/**
 * @returns {{pass:boolean, errors:object[], checks:{name:string,pass:boolean,detail?:string}[]}}
 */
export function validateOutput(students, skills, { classSize = null } = {}) {
  const schema = skills['student-data-schema'].config;
  const grading = skills['student-grading-rules'].config;
  const errors = [];
  const checks = [];
  const add = (code, index, s, field, message, value) =>
    errors.push({ code, index, id: s?.id ?? null, field: field ?? null, message, value, recoverable: !NON_RECOVERABLE.has(code) });
  const check = (name, fn) => {
    const before = errors.length;
    const detail = fn();
    checks.push({ name, pass: errors.length === before, ...(detail ? { detail } : {}) });
  };

  // 1. Non-empty array
  if (!Array.isArray(students)) {
    add('NOT_ARRAY', null, null, null, 'Agent output is not an array');
    checks.push({ name: 'NON_EMPTY_LIST', pass: false });
    return { pass: false, errors, checks };
  }
  check('NON_EMPTY_LIST', () => {
    if (students.length === 0) add('EMPTY_LIST', null, null, null, 'Student list is empty');
  });
  if (students.length === 0) return { pass: false, errors, checks };

  // 2. Class capacity check (if configured)
  check('CLASS_CAPACITY', () => {
    if (Number.isInteger(classSize) && classSize > 0 && students.length > classSize) {
      add('CAPACITY_EXCEEDED', null, null, 'classSize', `Student count (${students.length}) exceeds classSize (${classSize})`);
    }
  });

  // 3. Exact schema fields
  check('SCHEMA_FIELDS', () => {
    students.forEach((s, i) => {
      const keys = Object.keys(s ?? {});
      const extra = keys.filter((k) => !ALLOWED_FIELDS.includes(k));
      const missing = ALLOWED_FIELDS.filter((k) => !keys.includes(k));
      if (extra.length || missing.length) {
        add('SCHEMA_FIELD', i, s, null, `Invalid fields: extra [${extra}] missing [${missing}]`);
      }
    });
  });

  // 4. Student ID & Full Name
  const idRe = new RegExp(schema.id.pattern);
  const nameRe = new RegExp(schema.name.pattern, 'u');
  check('IDENTITY_FIELDS', () => {
    students.forEach((s, i) => {
      if (typeof s.id !== 'string' || !idRe.test(s.id)) {
        add('INVALID_ID', i, s, 'id', `id "${s.id}" does not match ${schema.id.pattern}`, s.id);
      }
      const n = s.name;
      const words = typeof n === 'string' ? n.split(' ') : [];
      const ok =
        typeof n === 'string' &&
        !UNSAFE.test(n) &&
        n === n.trim() &&
        !/\s{2,}/.test(n) &&
        n.length >= schema.name.minLength &&
        n.length <= schema.name.maxLength &&
        nameRe.test(n) &&
        words.every((w) => w.charAt(0) === w.charAt(0).toLocaleUpperCase('vi'));
      if (!ok) add('INVALID_NAME', i, s, 'name', `name "${n}" is invalid or not normalized`, n);
    });
  });

  // 5. Unique Student ID
  check('UNIQUE_ID', () => {
    const seen = new Map();
    students.forEach((s, i) => {
      if (!seen.has(s.id)) seen.set(s.id, []);
      seen.get(s.id).push(i);
    });
    for (const [id, idxs] of seen) {
      if (idxs.length > 1) {
        errors.push({
          code: 'DUPLICATE_ID',
          index: null,
          indexes: idxs,
          id,
          field: 'id',
          message: `id "${id}" is duplicated ${idxs.length} times`,
          recoverable: true,
        });
      }
    }
  });

  // 6. Marks in [0.0, 10.0] and rounded to 2 decimals
  const badMarks = new Set();
  const { min, max, decimals } = grading.marks;
  check('MARKS_RANGE', () => {
    students.forEach((s, i) => {
      const m = s.marks;
      if (m === undefined || m === null) {
        add('MISSING_MARKS', i, s, 'marks', 'Missing student marks');
        badMarks.add(i);
      } else if (typeof m !== 'number' || !Number.isFinite(m)) {
        add('MARKS_NOT_NUMBER', i, s, 'marks', `marks "${m}" is not a valid number`, m);
        badMarks.add(i);
      } else if (m < min || m > max) {
        add('MARKS_OUT_OF_RANGE', i, s, 'marks', `marks ${m} is outside [${min}, ${max}]`, m);
        badMarks.add(i);
      } else if (!hasAtMostDecimals(m, decimals)) {
        add('MARKS_NOT_ROUNDED', i, s, 'marks', `marks ${m} is not rounded to ${decimals} decimals`, m);
      }
    });
  });

  // 7. Student Ranking tier matches ABK 5-tier table
  check('RANKING_VALID', () => {
    students.forEach((s, i) => {
      if (badMarks.has(i)) return;
      const expected = expectedRanking(round2(s.marks, decimals), grading.rankingTable);
      if (s.ranking !== expected) {
        add('RANKING_MISMATCH', i, s, 'ranking', `ranking "${s.ranking}" ≠ expected "${expected}" (marks ${s.marks})`, s.ranking);
      }
    });
  });

  // 8. Ordering & competition position (only when base data is clean)
  check('POSITION_ORDER', () => {
    const DATA_CODES = ['SCHEMA_FIELD', 'INVALID_ID', 'INVALID_NAME', 'DUPLICATE_ID', 'MISSING_MARKS', 'MARKS_NOT_NUMBER', 'MARKS_OUT_OF_RANGE', 'CAPACITY_EXCEEDED'];
    if (errors.some((e) => DATA_CODES.includes(e.code))) return 'skipped due to base data errors';
    let expectedPos = 0;
    students.forEach((s, i) => {
      const prev = students[i - 1];
      if (prev) {
        const ordered = prev.marks > s.marks || (prev.marks === s.marks && prev.id < s.id);
        if (!ordered) add('POSITION_ORDER', i, s, 'position', `Wrong order: ${prev.id}(${prev.marks}) before ${s.id}(${s.marks})`);
      }
      expectedPos = prev && prev.marks === s.marks ? expectedPos : i + 1;
      if (!Number.isInteger(s.position) || s.position !== expectedPos) {
        add('POSITION_MISMATCH', i, s, 'position', `position ${s.position} ≠ expected ${expectedPos}`, s.position);
      }
    });
  });

  return { pass: errors.length === 0, errors, checks };
}

export function groupByCode(errors) {
  return errors.reduce((acc, e) => ((acc[e.code] = (acc[e.code] ?? 0) + 1), acc), {});
}
