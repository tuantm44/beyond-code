// Harness: wraps Agent execution -> MAX_RETRIES loop bound, hard validation, self-healing, trace log.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudentAgent } from '../agent/agent.js';
import { loadSkills } from '../agent/skillLoader.js';
import { validateOutput, groupByCode } from './validator.js';
import { Trace } from './trace.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MAX_RETRIES = 2; // max 2 self-healing retries -> 3 rounds total

export function runHarness({
  input,
  classSize = null,
  maxRetries = MAX_RETRIES,
  publish = true,
  simulateBug = false,
  ignoreFeedback = false,
  quiet = false,
  source = 'memory',
  outDir = path.join(ROOT, 'output'),
  publicDir = path.join(ROOT, 'public'),
  logDir = path.join(ROOT, 'harness', 'logs'),
} = {}) {
  const retries = Math.max(0, Math.min(Number(maxRetries) || 0, 5));
  const totalRounds = retries + 1;
  const trace = new Trace({ logDir, quiet });
  const startedAt = Date.now();

  const skills = loadSkills();
  const agent = new StudentAgent({ skills, simulateBug, ignoreFeedback, classSize });
  const capLabel = Number.isInteger(classSize) && classSize > 0 ? ` | classSize=${classSize}` : '';
  trace.info('HARNESS', `Bắt đầu | nguồn=${source} | bản ghi=${Array.isArray(input) ? input.length : 'N/A'}${capLabel} | MAX_RETRIES=${retries}`);
  for (const s of agent.skillsUsed) trace.info('SKILL', `Nạp ${s.name}@${s.version} (#${s.hash})`);

  const history = [];
  let feedback = [];
  let result = null;
  let validation = null;
  let stopReason = '';

  for (let round = 1; round <= totalRounds; round++) {
    const tag = `ROUND ${round}/${totalRounds}`;
    trace.info(tag, round === 1 ? 'Agent chạy lần đầu' : `Agent tự sửa với ${feedback.length} lỗi phản hồi`);

    result = agent.run(input, feedback);
    trace.info(tag, `Skills dùng: ${result.skillsUsed.map((s) => s.name).join(', ')} | mode=${result.mode}`);
    for (const a of result.actions) trace.detail(tag, a);
    for (const r of result.repairs) trace.detail(tag, `repair: ${r}`);
    trace.info(tag, `Agent trả ${result.students.length} SV hợp lệ, ${result.rejected.length} bị loại`);

    validation = validateOutput(result.students, skills, { classSize });
    const byCode = groupByCode(validation.errors);
    history.push({
      round,
      status: validation.pass ? 'PASS' : 'FAIL',
      mode: result.mode,
      skills: result.skillsUsed.map((s) => `${s.name}@${s.version}`),
      students: result.students.length,
      rejected: result.rejected.length,
      repairs: result.repairs,
      checks: validation.checks,
      errorCount: validation.errors.length,
      errorsByCode: byCode,
      errors: validation.errors,
    });

    const checkLine = validation.checks.map((c) => `${c.name}:${c.pass ? '✔' : '✘'}`).join(' ');
    if (validation.pass) {
      trace.pass(tag, `Hard validation PASS | ${checkLine}`);
      stopReason = 'PASS';
      break;
    }

    trace.fail(tag, `Hard validation FAIL | ${validation.errors.length} lỗi ${JSON.stringify(byCode)}`);
    trace.detail(tag, checkLine);
    for (const e of validation.errors.slice(0, 30)) trace.detail(tag, `${e.code} [${e.id ?? '-'}] ${e.message}`);
    if (validation.errors.length > 30) trace.detail(tag, `... và ${validation.errors.length - 30} lỗi khác`);

    if (validation.errors.some((e) => !e.recoverable)) {
      trace.warn(tag, 'Lỗi không thể tự sửa -> dừng sớm, không gửi lại cho Agent');
      stopReason = 'NON_RECOVERABLE';
      break;
    }
    if (round === totalRounds) {
      trace.warn(tag, `Đã hết ${retries} lượt sửa (MAX_RETRIES) -> dừng`);
      stopReason = 'MAX_RETRIES_EXCEEDED';
      break;
    }
    feedback = validation.errors;
  }

  const status = validation?.pass ? 'PASS' : 'FAIL';
  const report = {
    status,
    stopReason,
    source,
    classSize: Number.isInteger(classSize) && classSize > 0 ? classSize : skills['student-data-schema'].config.defaultClassSize,
    roundsUsed: history.length,
    maxRounds: totalRounds,
    maxRetries: retries,
    durationMs: Date.now() - startedAt,
    finishedAt: new Date().toISOString(),
    skills: agent.skillsUsed,
    totals: {
      input: Array.isArray(input) ? input.length : 0,
      students: result?.students.length ?? 0,
      rejected: result?.rejected.length ?? 0,
    },
    rejected: result?.rejected ?? [],
    history: history.map(({ errors, ...h }) => ({ ...h, errors: errors.slice(0, 50) })),
    outputs: null,
    traceFiles: null,
  };

  if (status === 'PASS' && publish) {
    report.outputs = agent.publish(result, {
      outDir,
      publicDir,
      classSize,
      report: { ...report, history: report.history.map(({ errors, ...h }) => h) },
    });
    trace.pass('PUBLISH', `Đã xuất ${Object.values(report.outputs).map((f) => path.relative(ROOT, f)).join(', ')}`);
  } else if (status === 'FAIL') {
    trace.warn('PUBLISH', 'KHÔNG ghi dữ liệu vì kiểm định FAIL (giữ nguyên dữ liệu cũ)');
  }

  trace.info('SUMMARY', '──────────── BÁO CÁO TỔNG KẾT ────────────');
  trace[status === 'PASS' ? 'pass' : 'fail']('SUMMARY', `Kết quả: ${status} (${stopReason}) sau ${history.length}/${totalRounds} vòng, ${report.durationMs}ms`);
  for (const h of history) {
    trace.detail('SUMMARY', `Vòng ${h.round}: ${h.status} | mode=${h.mode} | SV=${h.students} | loại=${h.rejected} | lỗi=${h.errorCount} ${h.errorCount ? JSON.stringify(h.errorsByCode) : ''}`);
  }
  trace.detail('SUMMARY', `Đầu vào ${report.totals.input} → hợp lệ ${report.totals.students}, bị loại ${report.totals.rejected}`);
  for (const r of report.rejected) trace.detail('SUMMARY', `Loại #${r.sourceIndex} ${r.id || '∅'} "${r.name}" — ${r.reason}${r.field ? `:${r.field}` : ''}`);

  report.traceFiles = trace.flush(report);
  if (report.traceFiles && !quiet) console.log(`\nTrace log: ${path.relative(ROOT, report.traceFiles.log)}`);
  return { report, students: result?.students ?? [], rejected: result?.rejected ?? [] };
}
