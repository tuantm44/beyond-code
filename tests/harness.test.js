import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadSkills } from '../agent/skillLoader.js';
import { roundHalfUp, classifyMarks, computeAll } from '../agent/core/grading.js';
import { normalizeName, normalizeId, parseMarks } from '../agent/core/schema.js';
import { bubbleSort, mergeSort, quickSort, linearSearch, binarySearchById, buildStudentComparator, benchmarkAlgorithms } from '../agent/core/algorithms.js';
import { StudentListADT } from '../agent/core/studentAdt.js';
import { validateOutput } from '../harness/validator.js';
import { runHarness } from '../harness/harness.js';

const skills = loadSkills();
const schema = skills['student-data-schema'].config;
const grading = skills['student-grading-rules'].config;
const readDemo = (f) => JSON.parse(fs.readFileSync(new URL(`../demo/${f}`, import.meta.url), 'utf8'));
const run = (input, extra = {}) => runHarness({ input, publish: false, quiet: true, logDir: null, ...extra });
const mk = (id, marks, name = 'Nguyễn An') => ({ id, name, marks });

test('skill loader reads ABK v2.0.0 configs from SKILL.md', () => {
  assert.equal(grading.rankingTable.length, 5);
  assert.equal(grading.rankingTable[0].label, 'Excellent');
  assert.deepEqual(schema.fields, ['id', 'name', 'marks', 'ranking', 'position']);
});

test('5-tier ABK Student Ranking boundaries', () => {
  const cases = [
    [0, 'Fail'],
    [4.99, 'Fail'],
    [5.0, 'Medium'],
    [6.49, 'Medium'],
    [6.5, 'Good'],
    [7.49, 'Good'],
    [7.5, 'Very Good'],
    [8.99, 'Very Good'],
    [9.0, 'Excellent'],
    [10.0, 'Excellent'],
  ];
  for (const [m, expected] of cases) {
    assert.equal(classifyMarks(m, grading), expected, `marks=${m}`);
  }
  assert.equal(roundHalfUp(4.996, 2), 5);
  assert.equal(classifyMarks(roundHalfUp(4.996, 2), grading), 'Medium');
});

test('normalization of id, name, and marks', () => {
  assert.equal(normalizeName('  nguyễn   VĂN an '), 'Nguyễn Văn An');
  assert.equal(normalizeName('Ngô Thị <b>Lan</b>'), 'Ngô Thị Lan');
  assert.equal(normalizeId(' sv 001 '), 'SV001');
  assert.equal(parseMarks('9,4'), 9.4);
  assert.equal(parseMarks('abc'), 'abc');
  assert.equal(parseMarks(''), undefined);
});

test('Bubble Sort, Merge Sort, and Quick Sort produce identical order', () => {
  const sample = [mk('SV04', 6.5), mk('SV03', 8.2), mk('SV02', 8.2), mk('SV01', 9.5), mk('SV05', 4.1)];
  const cmp = buildStudentComparator('marks', 'desc');
  const b = bubbleSort(sample, cmp);
  const m = mergeSort(sample, cmp);
  const q = quickSort(sample, cmp);
  const ids = (r) => r.result.map((s) => s.id);
  assert.deepEqual(ids(b), ['SV01', 'SV02', 'SV03', 'SV04', 'SV05']);
  assert.deepEqual(ids(m), ids(b));
  assert.deepEqual(ids(q), ids(b));
  assert.ok(b.metrics.comparisons > 0 && m.metrics.comparisons > 0 && q.metrics.comparisons > 0);
});

test('Linear Search (partial) and Binary Search (exact ID)', () => {
  const sample = [mk('SV003', 7.0, 'Lê Cường'), mk('SV001', 9.4, 'Nguyễn Văn An'), mk('SV002', 8.2, 'Trần Bình')];
  const lin = linearSearch(sample, 'cuong');
  assert.equal(lin.matches.length, 1);
  assert.equal(lin.matches[0].id, 'SV003');

  const bin = binarySearchById(sample, 'SV002');
  assert.equal(bin.matches.length, 1);
  assert.equal(bin.matches[0].name, 'Trần Bình');
  assert.equal(binarySearchById(sample, 'SV999').matches.length, 0);
});

test('StudentListADT enforces class capacity and CRUD', () => {
  const adt = new StudentListADT({ students: [mk('SV001', 8.0)], capacity: 2, schema, grading });
  assert.equal(adt.size(), 1);
  assert.equal(adt.add(mk('SV002', 9.2, 'Trần Bình')).ok, true);
  assert.equal(adt.isFull(), true);
  assert.equal(adt.add(mk('SV003', 7.0, 'Lê Cường')).ok, false);
  assert.equal(adt.setCapacity(1).ok, false);
  assert.equal(adt.setCapacity(5).ok, true);
  assert.equal(adt.edit('SV002', mk('SV002', 6.5, 'Trần Bình')).ok, true);
  assert.equal(adt.delete('SV001').ok, true);
  assert.equal(adt.size(), 1);
});

test('benchmarkAlgorithms returns metrics for all sizes', () => {
  const { sortRows, searchRows } = benchmarkAlgorithms([50, 200]);
  assert.equal(sortRows.length, 2);
  assert.equal(searchRows.length, 2);
  assert.ok(sortRows[1].bubble.comparisons > sortRows[1].merge.comparisons);
  assert.ok(searchRows[1].linear.comparisons > searchRows[1].binary.comparisons);
});

test('validator catches ranking mismatch, position mismatch, out-of-range marks, duplicate ID, capacity exceeded', () => {
  const good = computeAll([mk('SV001', 9.2), mk('SV002', 7.6)], grading);
  assert.equal(validateOutput(good, skills).pass, true);
  const codes = (list, opts) => validateOutput(list, skills, opts).errors.map((e) => e.code);
  assert.ok(codes([{ ...good[0], ranking: 'Good' }, good[1]]).includes('RANKING_MISMATCH'));
  assert.ok(codes([{ ...good[0], position: 2 }, good[1]]).includes('POSITION_MISMATCH'));
  assert.ok(codes([{ ...good[0], marks: 11 }, good[1]]).includes('MARKS_OUT_OF_RANGE'));
  assert.ok(codes([good[0], { ...good[1], id: 'SV001' }]).includes('DUPLICATE_ID'));
  assert.ok(codes(good, { classSize: 1 }).includes('CAPACITY_EXCEEDED'));
  assert.ok(codes([]).includes('EMPTY_LIST'));
});

test('dirty sample data: FAIL round 1 -> self-heal -> PASS round 2', () => {
  const { report, students } = run(readDemo('students.sample.json'));
  assert.equal(report.status, 'PASS');
  assert.equal(report.roundsUsed, 2);
  assert.equal(report.history[0].status, 'FAIL');
  assert.equal(report.totals.rejected, 5);
  assert.equal(students.find((s) => s.id === 'SV008').marks, 10); // clamped from 11.5
  assert.equal(students.find((s) => s.id === 'SV003').marks, 7.25); // keep-last
  assert.equal(students.find((s) => s.id === 'SV015').ranking, 'Medium'); // 4.996 -> 5.00
});

test('clean data: PASS on round 1', () => {
  const { report } = run(readDemo('students.clean.json'));
  assert.equal(report.status, 'PASS');
  assert.equal(report.roundsUsed, 1);
});

test('simulate-bug triggers recompute self-healing and PASSES on round 2', () => {
  const { report } = run(readDemo('students.clean.json'), { simulateBug: true });
  assert.equal(report.history[0].status, 'FAIL');
  assert.equal(report.history[0].mode, 'buggy');
  assert.equal(report.status, 'PASS');
  assert.equal(report.roundsUsed, 2);
});

test('MAX_RETRIES stops infinite loop when Agent ignores feedback', () => {
  const { report } = run(readDemo('students.sample.json'), { ignoreFeedback: true });
  assert.equal(report.status, 'FAIL');
  assert.equal(report.stopReason, 'MAX_RETRIES_EXCEEDED');
  assert.equal(report.roundsUsed, 3);
});

test('empty list stops immediately as non-recoverable', () => {
  const { report } = run([]);
  assert.equal(report.status, 'FAIL');
  assert.equal(report.stopReason, 'NON_RECOVERABLE');
  assert.equal(report.roundsUsed, 1);
});
