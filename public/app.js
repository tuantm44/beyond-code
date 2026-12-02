// Web UI for Soft Development ABK — Student Management System.
// Uses the shared StudentListADT (/core/studentAdt.js), explicit Sort/Search Algorithms (/core/algorithms.js),
// and skill configs (/data/rules.json). Save & Verify sends data through the server Harness.
import { StudentListADT } from '/core/studentAdt.js';
import { normalizeStudent } from '/core/schema.js';
import { classifyMarks, roundHalfUp } from '/core/grading.js';
import { benchmarkAlgorithms } from '/core/algorithms.js';

const $ = (sel) => document.querySelector(sel);
const RANK_CLASS = {
  Excellent: 'excellent',
  'Very Good': 'verygood',
  Good: 'good',
  Medium: 'medium',
  Fail: 'fail',
};

const state = {
  rules: null,
  adt: null,
  dirty: false,
  editingId: null,
  flashId: null,
};

/* ---------- Safe DOM builder (no innerHTML with user data) ---------- */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

function toast(msg, type = '') {
  const t = h('div', { class: `toast ${type}` }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4200);
}

const fmt = (n) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) : '—');
const tierRange = (t) => `[${t.min.toFixed(1)} – ${t.max.toFixed(1)}${t.inclusiveMax ? ']' : ')'}`;

async function api(url, opts = {}) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 422) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/* ---------- Load Initial Data ---------- */
async function load() {
  const [rules, data, report] = await Promise.all([api('/data/rules.json'), api('/api/students'), api('/api/report')]);
  state.rules = rules;
  const students = data.students || [];
  const cap = Math.max(students.length, data.meta?.classSize || rules.schema.defaultClassSize || 30);
  state.adt = new StudentListADT({ students, capacity: cap, schema: rules.schema, grading: rules.grading });
  buildStaticUI();
  renderReport(report);
  refresh();
}

function setDirty(v) {
  state.dirty = v;
  $('#dirtyBadge').classList.toggle('hidden', !v);
}

function buildStaticUI() {
  const { grading, skills } = state.rules;
  const sel = $('#filterRanking');
  sel.replaceChildren(
    h('option', { value: '' }, 'All Rankings'),
    ...grading.rankingTable.map((t) => h('option', { value: t.label }, `${t.label} ${tierRange(t)}`)),
  );
  const tiers = grading.rankingTable.map((t) => `${t.label} ${tierRange(t)}`).join(' · ');
  $('#rulesHint').textContent = `Skills: ${skills.map((s) => `${s.name}@${s.version}`).join(', ')} — ${tiers}.`;
}

/* ---------- Render Capacity, Stats, Table, Telemetry ---------- */
function refresh() {
  renderCapacity();
  const rankedAll = state.adt.toRankedArray();
  renderStats(rankedAll);
  renderTable();
}

function renderCapacity() {
  const count = state.adt.size();
  const cap = state.adt.capacity;
  const left = state.adt.remainingSlots();
  const full = state.adt.isFull();
  const pct = Math.min(100, Math.round((count / cap) * 100));

  $('#classSizeInput').value = cap;
  const status = $('#capStatus');
  status.className = `cap-status ${full ? 'full' : ''}`;
  status.textContent = full
    ? `${count} / ${cap} students — Class is full`
    : `${count} / ${cap} students · ${left} slot(s) remaining`;

  const fill = $('#capFill');
  fill.style.width = `${pct}%`;
  fill.className = `cap-fill ${full ? 'full' : ''}`;
  $('#btnAdd').disabled = full;
  $('#btnAdd').title = full ? 'Class is full — increase class size first' : 'Add a new student';
}

function renderStats(ranked) {
  const validMarks = ranked.map((s) => s.marks).filter((m) => typeof m === 'number');
  const avg = validMarks.length ? validMarks.reduce((a, b) => a + b, 0) / validMarks.length : null;
  const activeFilter = $('#filterRanking').value;
  const countTier = (label) => ranked.filter((s) => s.ranking === label).length;

  const card = (label, value, { cls = '', range = '', filterVal = null } = {}) =>
    h(
      'div',
      {
        class: `stat ${cls} ${filterVal ? 'clickable' : ''} ${filterVal && activeFilter === filterVal ? 'active' : ''}`,
        onclick: filterVal
          ? () => {
              $('#filterRanking').value = activeFilter === filterVal ? '' : filterVal;
              refresh();
            }
          : null,
        title: filterVal ? 'Click to filter by this ranking' : null,
      },
      h('div', { class: 'label' }, label),
      range ? h('div', { class: 'range' }, range) : null,
      h('div', { class: 'value' }, value),
    );

  $('#stats').replaceChildren(
    card('Class Size', `${state.adt.size()} / ${state.adt.capacity}`),
    card('Average Marks', avg === null ? '—' : avg.toFixed(2)),
    ...state.rules.grading.rankingTable.map((t) =>
      card(t.label, countTier(t.label), {
        cls: RANK_CLASS[t.label] || '',
        range: tierRange(t),
        filterVal: t.label,
      }),
    ),
  );
}

function renderTable() {
  const sortAlgo = $('#sortAlgo').value;
  const sortBy = $('#sortBy').value;
  const sortOrder = $('#sortOrder').value;
  const searchAlgo = $('#searchAlgo').value;
  const query = $('#search').value.trim();
  const rankFilter = $('#filterRanking').value;

  // 1) Explicit Sorting Algorithm via ADT
  const sortedOut = state.adt.sort({ algorithm: sortAlgo, by: sortBy, order: sortOrder });

  // 2) Explicit Searching Algorithm via ADT
  const searchOut = state.adt.search(query, { algorithm: searchAlgo, list: sortedOut.result });

  // 3) Optional ranking tier filter
  const visible = searchOut.matches.filter((s) => !rankFilter || s.ranking === rankFilter);

  // Render telemetry strip
  const sm = sortedOut.metrics;
  const fm = searchOut.metrics;
  $('#algoTelemetry').replaceChildren(
    h('span', {}, h('strong', {}, 'Sort: '), h('code', {}, `${sm.algorithm} (${sm.complexity})`), ` · n=${sm.n}, comparisons=${sm.comparisons}, swaps/writes=${sm.swaps}, ${sm.timeMs}ms`),
    h('span', {}, h('strong', {}, 'Search: '), h('code', {}, fm.algorithm), query ? ` · comparisons=${fm.comparisons}, found=${fm.found}${fm.preSorted ? ' (pre-sorted by ID)' : ''}, ${fm.timeMs}ms` : ' · idle'),
  );

  // Tie counter on competition position
  const posCount = sortedOut.result.reduce((m, s) => m.set(s.position, (m.get(s.position) || 0) + 1), new Map());

  const rows = visible.map((s) =>
    h(
      'tr',
      { class: s.id === state.flashId ? 'flash' : null },
      h(
        'td',
        { class: 'num' },
        h('span', { class: `rank ${s.position <= 3 ? `r${s.position}` : ''}` }, s.position ?? '—'),
        posCount.get(s.position) > 1 ? h('span', { class: 'tie', title: 'Tied position' }, '=') : null,
      ),
      h('td', { class: 'mono' }, s.id),
      h('td', {}, s.name),
      h('td', { class: 'num marks' }, fmt(s.marks)),
      h('td', {}, s.ranking ? h('span', { class: `hl ${RANK_CLASS[s.ranking] || ''}` }, s.ranking) : '—'),
      h(
        'td',
        {},
        h(
          'div',
          { class: 'actions' },
          h('button', { class: 'btn ghost icon', title: 'Edit', onclick: () => openModal(s.id) }, '✏️'),
          h('button', { class: 'btn ghost icon', title: 'Delete', onclick: () => askDelete(s.id) }, '🗑️'),
        ),
      ),
    ),
  );

  $('#tbody').replaceChildren(...rows);
  $('#empty').classList.toggle('hidden', rows.length > 0);
  state.flashId = null;
}

/* ---------- Class Size Control ---------- */
function applyClassSize() {
  const res = state.adt.setCapacity($('#classSizeInput').value);
  if (!res.ok) {
    toast(res.errors[0], 'err');
    $('#classSizeInput').value = state.adt.capacity;
    return;
  }
  setDirty(true);
  refresh();
  toast(`Class capacity updated to ${res.capacity} students.`, 'ok');
}

/* ---------- Add / Edit Modal ---------- */
function openModal(id = null) {
  if (!id && state.adt.isFull()) {
    toast(`Class is full (${state.adt.size()}/${state.adt.capacity}). Increase class size first.`, 'warn');
    return;
  }
  state.editingId = id;
  const form = $('#form');
  form.reset();
  $('#formErrors').replaceChildren();
  $('#modalTitle').textContent = id ? `Edit Student ${id}` : 'Add Student';
  if (id) {
    const s = state.adt.getById(id);
    form.id.value = s.id;
    form.name.value = s.name;
    form.marks.value = s.marks ?? '';
  }
  updatePreview();
  $('#modal').showModal();
  (id ? form.name : form.id).focus();
}

function readForm() {
  const form = $('#form');
  return { id: form.id.value, name: form.name.value, marks: form.marks.value };
}

function updatePreview() {
  const s = normalizeStudent(readForm(), state.rules.schema);
  const validMarks = typeof s.marks === 'number' && s.marks >= 0 && s.marks <= 10;
  const rounded = validMarks ? roundHalfUp(s.marks, state.rules.grading.marks.decimals) : null;
  const ranking = validMarks ? classifyMarks(rounded, state.rules.grading) : null;

  $('#preview').replaceChildren(
    h('span', { class: 'kv' }, 'Normalized: '),
    h('b', {}, s.id || '—'),
    ' · ',
    h('b', {}, s.name || '—'),
    h('br'),
    h('span', { class: 'kv' }, 'Marks & Ranking: '),
    h('b', {}, fmt(rounded)),
    '  ',
    ranking ? h('span', { class: `hl ${RANK_CLASS[ranking]}` }, ranking) : '',
  );
}

function submitForm(ev) {
  ev.preventDefault();
  const raw = readForm();
  const res = state.editingId ? state.adt.edit(state.editingId, raw) : state.adt.add(raw);
  if (!res.ok) {
    $('#formErrors').replaceChildren(...res.errors.map((e) => h('li', {}, e)));
    return;
  }
  state.flashId = res.student.id;
  $('#modal').close();
  setDirty(true);
  refresh();
  toast(state.editingId ? `Updated ${res.student.id}` : `Added ${res.student.id} — ${res.student.name}`, 'ok');
}

/* ---------- Delete ---------- */
function askDelete(id) {
  const s = state.adt.getById(id);
  $('#confirmText').textContent = `Delete student ${s.id} — ${s.name}?`;
  const dlg = $('#confirm');
  $('#confirmYes').onclick = () => {
    state.adt.delete(id);
    dlg.close();
    setDirty(true);
    refresh();
    toast(`Deleted ${id}`, 'warn');
  };
  $('#confirmNo').onclick = () => dlg.close();
  dlg.showModal();
}

/* ---------- Benchmark & Algorithm Effectiveness Evaluation ---------- */
function runBenchmark() {
  const btn = $('#btnBenchmark');
  btn.disabled = true;
  try {
    const { sortRows, searchRows } = benchmarkAlgorithms([100, 500, 1000, 2000]);

    const sortTable = h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        { class: 'bench-table' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { class: 'num' }, 'N (Students)'),
            h('th', { class: 'num' }, 'Bubble Sort O(n²)'),
            h('th', { class: 'num' }, 'Merge Sort O(n log n)'),
            h('th', { class: 'num' }, 'Quick Sort O(n log n)'),
            h('th', { class: 'num' }, 'Speedup (Bubble / Merge)'),
          ),
        ),
        h(
          'tbody',
          {},
          ...sortRows.map((r) => {
            const ratio = r.merge.comparisons ? (r.bubble.comparisons / r.merge.comparisons).toFixed(1) : '—';
            return h(
              'tr',
              {},
              h('td', { class: 'num mono' }, r.n),
              h('td', { class: 'num' }, `${r.bubble.comparisons.toLocaleString()} cmp · ${r.bubble.timeMs}ms`),
              h('td', { class: 'num' }, `${r.merge.comparisons.toLocaleString()} cmp · ${r.merge.timeMs}ms`),
              h('td', { class: 'num' }, `${r.quick.comparisons.toLocaleString()} cmp · ${r.quick.timeMs}ms`),
              h('td', { class: 'num mono' }, `${ratio}× fewer cmps`),
            );
          }),
        ),
      ),
    );

    const searchTable = h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        { class: 'bench-table' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { class: 'num' }, 'N (Sorted by ID)'),
            h('th', { class: 'num' }, 'Target ID'),
            h('th', { class: 'num' }, 'Linear Search O(n)'),
            h('th', { class: 'num' }, 'Binary Search O(log n)'),
            h('th', { class: 'num' }, 'Comparison Reduction'),
          ),
        ),
        h(
          'tbody',
          {},
          ...searchRows.map((r) => {
            const ratio = r.binary.comparisons ? (r.linear.comparisons / r.binary.comparisons).toFixed(1) : '—';
            return h(
              'tr',
              {},
              h('td', { class: 'num mono' }, r.n),
              h('td', { class: 'num mono' }, r.targetId),
              h('td', { class: 'num' }, `${r.linear.comparisons.toLocaleString()} cmp · ${r.linear.timeMs}ms`),
              h('td', { class: 'num' }, `${r.binary.comparisons} cmp · ${r.binary.timeMs}ms`),
              h('td', { class: 'num mono' }, `${ratio}× fewer cmps`),
            );
          }),
        ),
      ),
    );

    const note = h(
      'div',
      { class: 'bench-note' },
      h('strong', {}, 'Evaluation Summary: '),
      'Merge Sort (primary) guarantees O(n log n) time in all cases and preserves tie stability, whereas Bubble Sort degrades quadratically O(n²). ',
      'Quick Sort (alternative) achieves comparable O(n log n) speed with O(log n) in-place auxiliary space (lower memory footprint than Merge Sort’s O(n)), though it is not stable. ',
      'For exact Student ID lookup on sorted data, Binary Search O(log n) cuts comparisons from hundreds/thousands down to ≤ 11 steps for N = 2000; Linear Search O(n) remains useful for partial name/ID matching on unsorted lists.',
    );

    $('#benchmarkOutput').replaceChildren(h('div', { class: 'bench-grid' }, sortTable, searchTable, note));
    toast('Benchmark completed for N = 100, 500, 1000, 2000.', 'ok');
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Harness Save & Reset ---------- */
async function saveViaHarness(url = '/api/students', payload = { students: state.adt.toRawArray(), classSize: state.adt.capacity }) {
  const btn = $('#btnSave');
  btn.disabled = true;
  try {
    const data = await api(url, { method: 'POST', body: JSON.stringify(payload) });
    renderReport(data.report);
    if (data.report.status === 'PASS') {
      const cap = Math.max(data.students.length, data.report.classSize || state.adt.capacity);
      state.adt = new StudentListADT({ students: data.students, capacity: cap, schema: state.rules.schema, grading: state.rules.grading });
      setDirty(false);
      refresh();
      toast(`Harness PASS in ${data.report.roundsUsed} round(s) — saved ${data.students.length} students`, 'ok');
    } else {
      toast(`Harness FAIL (${data.report.stopReason}) — data was not overwritten`, 'err');
    }
  } catch (err) {
    toast(`Error: ${err.message}`, 'err');
  } finally {
    btn.disabled = false;
  }
}

function renderReport(r) {
  const box = $('#report');
  const pill = $('#reportStatus');
  if (!r) {
    box.textContent = 'No report yet.';
    pill.textContent = '—';
    pill.className = 'pill';
    return;
  }
  pill.textContent = r.status;
  pill.className = `pill ${r.status === 'PASS' ? 'pass' : 'fail'}`;
  const when = new Date(r.finishedAt).toLocaleString();

  box.replaceChildren(
    h(
      'div',
      {},
      h('span', { class: 'kv' }, 'Source: '), r.source,
      h('span', { class: 'kv' }, ' · Time: '), when,
      h('span', { class: 'kv' }, ' · Rounds: '), `${r.roundsUsed}/${r.maxRounds}`,
      h('span', { class: 'kv' }, ' · Stop: '), r.stopReason,
    ),
    h('div', {}, h('span', { class: 'kv' }, 'Skills: '), r.skills.map((s) => `${s.name}@${s.version}`).join(', ')),
    h(
      'div',
      { class: 'rounds' },
      ...r.history.map((round) =>
        h(
          'div',
          { class: `round ${round.status === 'PASS' ? 'pass' : 'fail'}` },
          h('h4', {}, `Round ${round.round}: ${round.status}`, h('span', { class: 'kv' }, ` (mode=${round.mode})`)),
          h('div', { class: 'kv' }, `Valid: ${round.students} · Rejected: ${round.rejected} · Errors: ${round.errorCount}`),
          round.errorCount ? h('ul', {}, ...Object.entries(round.errorsByCode).map(([c, n]) => h('li', {}, `${c} × ${n}`))) : null,
          round.repairs?.length ? h('ul', {}, ...round.repairs.slice(0, 8).map((x) => h('li', {}, `🔧 ${x}`))) : null,
        ),
      ),
    ),
    r.rejected?.length
      ? h(
          'div',
          { class: 'rejected' },
          h('b', {}, `Rejected records (${r.rejected.length}):`),
          h('ul', {}, ...r.rejected.map((x) => h('li', {}, `${x.id || '∅'} — ${x.name || '∅'}: ${x.reason}${x.field ? ` [${x.field}]` : ''}`))),
        )
      : null,
  );
}

/* ---------- Export JSON ---------- */
function exportJson() {
  const payload = {
    exportedAt: new Date().toISOString(),
    classSize: state.adt.capacity,
    count: state.adt.size(),
    students: state.adt.toRankedArray(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: 'students.ranked.json' });
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Wire Events ---------- */
$('#btnSetCapacity').addEventListener('click', applyClassSize);
$('#classSizeInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') applyClassSize();
});
$('#btnAdd').addEventListener('click', () => openModal());
$('#btnCancel').addEventListener('click', () => $('#modal').close());
$('#form').addEventListener('submit', submitForm);
$('#form').addEventListener('input', updatePreview);
$('#search').addEventListener('input', renderTable);
$('#searchAlgo').addEventListener('change', renderTable);
$('#sortAlgo').addEventListener('change', renderTable);
$('#sortBy').addEventListener('change', renderTable);
$('#sortOrder').addEventListener('change', renderTable);
$('#filterRanking').addEventListener('change', refresh);
$('#btnSave').addEventListener('click', () => saveViaHarness());
$('#btnExport').addEventListener('click', exportJson);
$('#btnBenchmark').addEventListener('click', runBenchmark);
$('#btnReset').addEventListener('click', () => {
  if (state.dirty && !confirm('Discard unsaved changes and reload sample data?')) return;
  saveViaHarness('/api/reset', {});
});
window.addEventListener('beforeunload', (e) => {
  if (state.dirty) e.preventDefault();
});

load().catch((err) => {
  console.error(err);
  toast(`Failed to load data: ${err.message}. Make sure "node server.js" is running.`, 'err');
});
