// Đọc các file SKILL.md: frontmatter (name/version/description) + khối ```json skill-config```.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const SKILLS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills');
export const REQUIRED_SKILLS = ['student-data-schema', 'student-grading-rules'];

export function parseSkill(markdown, file = '<memory>') {
  const meta = {};
  const fm = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fm) {
    for (const line of fm[1].split(/\r?\n/)) {
      const m = line.match(/^([\w-]+):\s*(.*)$/);
      if (m) meta[m[1]] = m[2].trim();
    }
  }
  if (!meta.name) throw new Error(`SKILL thiếu frontmatter "name": ${file}`);

  const block = markdown.match(/```json skill-config\r?\n([\s\S]*?)```/);
  if (!block) throw new Error(`SKILL "${meta.name}" thiếu khối \`\`\`json skill-config\`\`\`: ${file}`);
  let config;
  try {
    config = JSON.parse(block[1]);
  } catch (err) {
    throw new Error(`SKILL "${meta.name}" có skill-config không phải JSON hợp lệ: ${err.message}`);
  }

  return {
    name: meta.name,
    version: meta.version || '0.0.0',
    description: meta.description || '',
    file,
    hash: crypto.createHash('sha256').update(markdown).digest('hex').slice(0, 10),
    config,
  };
}

/** Nạp toàn bộ skill trong thư mục, trả về map name -> skill. */
export function loadSkills(dir = SKILLS_DIR, required = REQUIRED_SKILLS) {
  const skills = {};
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(dir, entry.name, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const skill = parseSkill(fs.readFileSync(file, 'utf8'), file);
    skills[skill.name] = skill;
  }
  for (const name of required) {
    if (!skills[name]) throw new Error(`Thiếu skill bắt buộc: ${name} (thư mục ${dir})`);
  }
  return skills;
}

export function describeSkills(skills) {
  return Object.values(skills).map((s) => ({ name: s.name, version: s.version, hash: s.hash }));
}
