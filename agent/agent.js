// Orchestrating Agent (Soft Development ABK):
// Reads SKILL.md -> normalizes -> applies self-healing directives from Harness -> computes ranking -> publishes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSkills, describeSkills } from './skillLoader.js';
import { normalizeStudent } from './core/schema.js';
import { roundHalfUp, classifyMarks, compareForRanking, assignPositions, toPublicRecord } from './core/grading.js';
import { mergeSort } from './core/algorithms.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export class StudentAgent {
  /**
   * @param {object} opts
   * @param {object} [opts.skills]          loaded skills map
   * @param {boolean} [opts.simulateBug]    round 1 intentionally mis-ranks/unrounds to demo self-healing
   * @param {boolean} [opts.ignoreFeedback] ignore Harness feedback to demo MAX_RETRIES bound
   * @param {number|null} [opts.classSize]  optional class capacity limit
   */
  constructor({ skills = loadSkills(), simulateBug = false, ignoreFeedback = false, classSize = null } = {}) {
    this.skills = skills;
    this.schema = skills['student-data-schema'].config;
    this.grading = skills['student-grading-rules'].config;
    this.simulateBug = simulateBug;
    this.ignoreFeedback = ignoreFeedback;
    this.classSize = classSize;
    this.directives = [];
    this.directiveKeys = new Set();
    this.lastOrder = [];
    this.strictCompute = !simulateBug;
  }

  get skillsUsed() {
    return describeSkills(this.skills);
  }

  policyOf(code) {
    return this.schema.repairPolicies[code] ?? 'unknown';
  }

  /** Convert Harness errors into stable repair directives anchored to source record indices. */
  ingestFeedback(errors) {
    const notes = [];
    for (const e of errors) {
      const policy = this.policyOf(e.code);
      const src = Number.isInteger(e.index) ? this.lastOrder[e.index] : undefined;
      const directive = { code: e.code, policy, src, field: e.field, id: e.id };
      const key = `${e.code}|${src ?? ''}|${e.field ?? ''}|${e.code === 'DUPLICATE_ID' ? e.id : ''}`;
      if (this.directiveKeys.has(key)) continue;
      this.directiveKeys.add(key);
      this.directives.push(directive);
      if (policy === 'recompute') this.strictCompute = true;
      notes.push(`${e.code} -> ${policy}`);
    }
    return notes;
  }

  /**
   * One execution pass. Always re-runs from raw input + accumulated directives (idempotent).
   * @param {any[]} rawInput
   * @param {object[]} feedback errors from previous Harness validation round
   */
  run(rawInput, feedback = []) {
    const actions = [];
    if (feedback.length && !this.ignoreFeedback) {
      const notes = this.ingestFeedback(feedback);
      actions.push(`Nhận ${feedback.length} lỗi từ Harness, thêm ${notes.length} chỉ thị sửa`);
    } else if (feedback.length) {
      actions.push(`Bỏ qua ${feedback.length} lỗi (chế độ ignoreFeedback)`);
    }

    // 1) Normalize via student-data-schema
    const list = Array.isArray(rawInput) ? rawInput : [];
    let records = list.map((raw, i) => ({ _src: i, ...normalizeStudent(raw, this.schema) }));
    actions.push(`[student-data-schema] Chuẩn hóa ${records.length} bản ghi`);

    // 2) Self-heal according to repairPolicies
    const { kept, rejected, repairs } = this.applyRepairs(records);
    records = kept;

    // 3) Compute ranking & competition position via student-grading-rules (Merge Sort)
    const ordered = this.strictCompute ? this.computeStrict(records) : this.computeBuggy(records);
    actions.push(`[student-grading-rules] Xếp hạng bằng Merge Sort (${this.strictCompute ? 'strict' : 'SIMULATED-BUG'})`);

    this.lastOrder = ordered.map((s) => s._src);
    return {
      students: ordered.map(toPublicRecord),
      rejected,
      repairs,
      actions,
      mode: this.strictCompute ? 'strict' : 'buggy',
      skillsUsed: this.skillsUsed,
    };
  }

  applyRepairs(records) {
    const rejected = [];
    const repairs = [];
    const reject = (r, d) => {
      rejected.push({ sourceIndex: r._src, id: r.id, name: r.name, reason: d.code, field: d.field ?? null });
      repairs.push(`REJECT #${r._src} (${r.id || '∅'}) vì ${d.code}${d.field ? `:${d.field}` : ''}`);
    };

    // a) Reject invalid records
    const rejectSrc = new Map();
    for (const d of this.directives) {
      if (d.policy === 'reject-record' && d.src !== undefined && !rejectSrc.has(d.src)) rejectSrc.set(d.src, d);
    }
    let kept = records.filter((r) => {
      const d = rejectSrc.get(r._src);
      if (d) reject(r, d);
      return !d;
    });

    // b) Clamp out-of-range marks
    const { min, max } = this.schema.marks;
    for (const d of this.directives) {
      if (d.policy !== 'clamp') continue;
      const r = kept.find((x) => x._src === d.src);
      if (r && typeof r.marks === 'number' && (r.marks < min || r.marks > max)) {
        const clamped = Math.min(max, Math.max(min, r.marks));
        repairs.push(`CLAMP #${r._src} (${r.id}) marks: ${r.marks} -> ${clamped}`);
        r.marks = clamped;
      }
    }

    // c) Duplicate ID -> keep-last
    for (const d of this.directives) {
      if (d.policy !== 'keep-last' || !d.id) continue;
      const dups = kept.filter((x) => x.id === d.id);
      if (dups.length < 2) continue;
      const last = dups.reduce((a, b) => (b._src > a._src ? b : a));
      for (const r of dups) if (r !== last) reject(r, d);
      kept = kept.filter((x) => x.id !== d.id || x === last);
    }

    // d) Capacity exceeded -> truncate excess records
    if (this.directives.some((d) => d.policy === 'truncate') && Number.isInteger(this.classSize) && kept.length > this.classSize) {
      const excess = kept.slice(this.classSize);
      kept = kept.slice(0, this.classSize);
      for (const r of excess) reject(r, { code: 'CAPACITY_EXCEEDED', field: 'classSize' });
    }

    return { kept, rejected, repairs };
  }

  computeStrict(records) {
    const decimals = this.grading.marks.decimals;
    const { min, max } = this.grading.marks;
    const classified = records.map((r) => {
      const valid = typeof r.marks === 'number' && Number.isFinite(r.marks) && r.marks >= min && r.marks <= max;
      const marks = valid ? roundHalfUp(r.marks, decimals) : r.marks;
      return { ...r, marks, ranking: valid ? classifyMarks(marks, this.grading) : null };
    });
    const { result: sorted } = mergeSort(classified, compareForRanking);
    return assignPositions(sorted, this.grading);
  }

  /** Intentionally buggy pass for self-healing demo: wrong tier boundaries & no tie-handling. */
  computeBuggy(records) {
    const { min, max } = this.grading.marks;
    const classified = records.map((r) => {
      const ok = typeof r.marks === 'number' && r.marks >= min && r.marks <= max;
      // Intentional bug: uses old 4-tier threshold (>= 8.0 instead of >= 9.0 / >= 7.5)
      const ranking = !ok ? null : r.marks >= 8.0 ? 'Excellent' : r.marks >= 6.5 ? 'Good' : r.marks >= 5.0 ? 'Medium' : 'Fail';
      return { ...r, ranking };
    });
    const { result: sorted } = mergeSort(classified, compareForRanking);
    return sorted.map((s, i) => ({ ...s, position: typeof s.marks === 'number' ? i + 1 : null }));
  }

  /** Publish canonical JSON + Web UI data. Only invoked by Harness upon PASS. */
  publish(
    result,
    { outDir = path.join(ROOT, 'output'), publicDir = path.join(ROOT, 'public'), report = null, classSize = null } = {},
  ) {
    const dataDir = path.join(publicDir, 'data');
    fs.mkdirSync(outDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });

    const effectiveClassSize = Math.max(
      result.students.length,
      Number.isInteger(classSize) && classSize > 0 ? classSize : this.schema.defaultClassSize,
    );

    const payload = {
      meta: {
        generatedAt: new Date().toISOString(),
        generator: 'StudentAgent (Soft Development ABK)',
        skills: this.skillsUsed,
        classSize: effectiveClassSize,
        count: result.students.length,
        rejectedCount: result.rejected.length,
      },
      students: result.students,
      rejected: result.rejected,
    };
    const rules = {
      generatedAt: payload.meta.generatedAt,
      skills: this.skillsUsed,
      schema: this.schema,
      grading: this.grading,
    };

    const files = {
      ranked: path.join(outDir, 'students.ranked.json'),
      publicData: path.join(dataDir, 'students.json'),
      rules: path.join(dataDir, 'rules.json'),
    };
    writeJsonAtomic(files.ranked, payload);
    writeJsonAtomic(files.publicData, payload);
    writeJsonAtomic(files.rules, rules);
    if (report) {
      files.report = path.join(dataDir, 'report.json');
      writeJsonAtomic(files.report, report);
    }
    return files;
  }
}

function writeJsonAtomic(file, data) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}
