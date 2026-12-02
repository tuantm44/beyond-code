// Normalization and input validation according to skill "student-data-schema" (Soft Development ABK).
// Pure ESM — shared between Agent (Node.js) and Web UI (browser).

const HTML_TAG = /<[^>]*>/g;
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[<>"'`{}\\\u0000-\u001F\u007F]/g;

export function sanitizeText(value) {
  if (value === null || value === undefined) return '';
  return String(value).normalize('NFC').replace(HTML_TAG, '').replace(UNSAFE_CHARS, '');
}

export function normalizeId(value) {
  return sanitizeText(value).replace(/\s+/g, '').toUpperCase();
}

export function normalizeName(value) {
  return sanitizeText(value)
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toLocaleUpperCase('vi') + w.slice(1).toLocaleLowerCase('vi'))
    .join(' ');
}

/**
 * Parse a student's mark:
 *  - finite number -> rounded to at most `maxDecimals`
 *  - numeric string ("8,5", " 7.25 ") -> number
 *  - empty/null/undefined -> undefined (missing mark)
 *  - non-numeric string -> sanitized string (so Harness catches MARKS_NOT_NUMBER)
 */
export function parseMarks(value, maxDecimals = 2) {
  if (value === null || value === undefined) return undefined;
  let num;
  if (typeof value === 'number') {
    num = value;
  } else {
    const s = sanitizeText(value).trim().replace(',', '.');
    if (s === '') return undefined;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return sanitizeText(value).trim();
    num = Number(s);
  }
  if (!Number.isFinite(num)) return String(value);
  const f = 10 ** maxDecimals;
  return Math.round(num * f + (num >= 0 ? 1e-9 : -1e-9)) / f;
}

export function normalizeStudent(raw, schemaCfg) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const maxDec = schemaCfg?.marks?.maxDecimals ?? 2;
  return {
    id: normalizeId(r.id ?? r.maSV),
    name: normalizeName(r.name ?? r.hoTen),
    marks: parseMarks(r.marks ?? r.gpa, maxDec),
  };
}

/**
 * Validate a single student record entered from the Web UI form.
 * Returns an array of error messages (empty = valid).
 */
export function validateStudentInput(student, schemaCfg, existingIds = []) {
  const errs = [];
  if (!new RegExp(schemaCfg.id.pattern).test(student.id)) {
    errs.push('Student ID must be 3–16 uppercase letters, digits, _ or - (e.g. SV001).');
  } else if (existingIds.includes(student.id)) {
    errs.push(`Student ID "${student.id}" already exists.`);
  }

  const { minLength, maxLength, pattern } = schemaCfg.name;
  if (
    student.name.length < minLength ||
    student.name.length > maxLength ||
    !new RegExp(pattern, 'u').test(student.name)
  ) {
    errs.push(`Full name must contain letters, spaces, . or - (${minLength}–${maxLength} chars).`);
  }

  const { min, max } = schemaCfg.marks;
  if (student.marks === undefined) {
    errs.push('Marks is required.');
  } else if (typeof student.marks !== 'number' || !Number.isFinite(student.marks)) {
    errs.push('Marks must be a valid number.');
  } else if (student.marks < min || student.marks > max) {
    errs.push(`Marks must be between ${min} and ${max}.`);
  }

  return errs;
}
