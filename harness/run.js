#!/usr/bin/env node
// CLI: node harness/run.js --input demo/students.sample.json [--class-size 30] [--simulate-bug] [--ignore-feedback] [--no-publish] [--max-retries 2] [--quiet]
import fs from 'node:fs';
import path from 'node:path';
import { runHarness, MAX_RETRIES } from './harness.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const inputPath = path.resolve(opt('--input', 'demo/students.sample.json'));
let input;
try {
  input = JSON.parse(fs.readFileSync(inputPath, 'utf8').replace(/^\uFEFF/, ''));
} catch (err) {
  console.error(`Không đọc được file đầu vào ${inputPath}: ${err.message}`);
  process.exit(2);
}
let classSize = opt('--class-size', null);
classSize = classSize !== null ? Number(classSize) : null;

if (input && !Array.isArray(input) && Array.isArray(input.students)) {
  if (classSize === null && Number.isInteger(input.meta?.classSize)) classSize = input.meta.classSize;
  input = input.students;
}

const { report } = runHarness({
  input,
  classSize,
  source: path.relative(process.cwd(), inputPath),
  maxRetries: Number(opt('--max-retries', MAX_RETRIES)),
  simulateBug: flag('--simulate-bug'),
  ignoreFeedback: flag('--ignore-feedback'),
  publish: !flag('--no-publish'),
  quiet: flag('--quiet'),
});

process.exitCode = report.status === 'PASS' ? 0 : 1;
