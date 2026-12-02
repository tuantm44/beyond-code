// Trace log: ghi từng sự kiện ra console (có màu) + file .log (văn bản) + file .json (máy đọc).
import fs from 'node:fs';
import path from 'node:path';

const C = { reset: '\x1b[0m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', bold: '\x1b[1m' };

export class Trace {
  constructor({ logDir, quiet = false, runId = new Date().toISOString().replace(/[:.]/g, '-') } = {}) {
    this.runId = runId;
    this.logDir = logDir;
    this.quiet = quiet;
    this.events = [];
    this.lines = [];
  }

  log(level, tag, message, data) {
    const ts = new Date().toISOString();
    this.events.push({ ts, level, tag, message, ...(data !== undefined ? { data } : {}) });
    const line = `[${ts}] ${level.padEnd(5)} ${tag.padEnd(14)} ${message}`;
    this.lines.push(line);
    if (!this.quiet) {
      const color = { PASS: C.green, FAIL: C.red, WARN: C.yellow, INFO: C.cyan, DETAIL: C.dim }[level] ?? '';
      console.log(`${C.dim}[${new Date(ts).toLocaleTimeString('en-GB', { hour12: false })}]${C.reset} ${color}${level.padEnd(5)}${C.reset} ${C.bold}${tag.padEnd(14)}${C.reset} ${message}`);
    }
  }

  info(tag, msg, data) { this.log('INFO', tag, msg, data); }
  pass(tag, msg, data) { this.log('PASS', tag, msg, data); }
  fail(tag, msg, data) { this.log('FAIL', tag, msg, data); }
  warn(tag, msg, data) { this.log('WARN', tag, msg, data); }
  detail(tag, msg, data) { this.log('DETAIL', tag, `  • ${msg}`, data); }

  /** Ghi file trace; trả về đường dẫn. */
  flush(summary) {
    if (!this.logDir) return null;
    fs.mkdirSync(this.logDir, { recursive: true });
    const base = path.join(this.logDir, `trace-${this.runId}`);
    fs.writeFileSync(`${base}.log`, this.lines.join('\n') + '\n', 'utf8');
    fs.writeFileSync(`${base}.json`, JSON.stringify({ runId: this.runId, summary, events: this.events }, null, 2), 'utf8');
    fs.writeFileSync(path.join(this.logDir, 'latest.log'), this.lines.join('\n') + '\n', 'utf8');
    return { log: `${base}.log`, json: `${base}.json` };
  }
}
