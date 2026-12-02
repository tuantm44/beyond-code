// Minimal HTTP server (zero external dependencies): serves public/, shared core/ ADT & algorithms, and Harness API.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runHarness } from './harness/harness.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const CORE = path.join(ROOT, 'agent', 'core');
const DATA = path.join(PUBLIC, 'data');
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function serveFile(res, baseDir, relPath) {
  const file = path.normalize(path.join(baseDir, relPath));
  if (!file.startsWith(baseDir + path.sep) && file !== baseDir) return sendJson(res, 403, { error: 'Forbidden' });
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return sendJson(res, 404, { error: 'Not found' });
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(file).pipe(res);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Payload too large (>1MB)'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'));
      } catch {
        reject(Object.assign(new Error('Body is not valid JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function ensureData() {
  if (fs.existsSync(path.join(DATA, 'students.json')) && fs.existsSync(path.join(DATA, 'rules.json'))) return;
  console.log('No public/data found -> running Harness on demo/students.sample.json...');
  const input = readJson(path.join(ROOT, 'demo', 'students.sample.json'), []);
  runHarness({ input, source: 'demo/students.sample.json (auto)', quiet: true });
}

function runAndRespond(res, input, source, classSize = null) {
  const { report, students, rejected } = runHarness({ input, classSize, source, quiet: true });
  console.log(`[harness] ${source}: ${report.status} after ${report.roundsUsed} round(s) (${report.totals.students} students, ${report.totals.rejected} rejected)`);
  sendJson(res, report.status === 'PASS' ? 200 : 422, { report, students, rejected });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = decodeURIComponent(url.pathname);
  try {
    if (p === '/api/students' && req.method === 'GET') {
      return sendJson(res, 200, readJson(path.join(DATA, 'students.json'), { meta: { classSize: 30 }, students: [], rejected: [] }));
    }
    if (p === '/api/report' && req.method === 'GET') {
      return sendJson(res, 200, readJson(path.join(DATA, 'report.json'), null));
    }
    if (p === '/api/students' && (req.method === 'POST' || req.method === 'PUT')) {
      const body = await readBody(req);
      const input = Array.isArray(body) ? body : body?.students;
      const classSize = !Array.isArray(body) && Number.isInteger(body?.classSize) ? body.classSize : null;
      if (!Array.isArray(input)) return sendJson(res, 400, { error: 'Expected student array or { students: [...], classSize }' });
      return runAndRespond(res, input, 'web-ui', classSize);
    }
    if (p === '/api/reset' && req.method === 'POST') {
      return runAndRespond(res, readJson(path.join(ROOT, 'demo', 'students.sample.json'), []), 'demo/students.sample.json (reset)', 30);
    }
    if (p.startsWith('/api/')) return sendJson(res, 404, { error: 'API route not found' });
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
    if (p.startsWith('/core/')) return serveFile(res, CORE, p.slice('/core/'.length));
    return serveFile(res, PUBLIC, p === '/' ? 'index.html' : p.slice(1));
  } catch (err) {
    console.error(err);
    return sendJson(res, err.status || 500, { error: err.message });
  }
});

export { server };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ensureData();
  server.listen(PORT, () => {
    console.log(`\n🎓 Soft Development ABK — Student Manager: http://localhost:${PORT}\n   (Ctrl+C to stop)`);
  });
}
