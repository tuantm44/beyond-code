// Explicit Sorting & Searching Algorithms with operation counters for evaluation.
// Pure ESM — shared between Agent (Node.js) and Web UI (browser).

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export const foldText = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

/* ============================================================================
 * SORTING ALGORITHMS
 * ============================================================================ */

/**
 * 1. Bubble Sort (Basic algorithm, with early-exit optimization).
 *    Time: Best O(n), Avg O(n^2), Worst O(n^2) | Space: O(1) auxiliary | Stable: Yes
 */
export function bubbleSort(items, compareFn) {
  const arr = [...items];
  const n = arr.length;
  let comparisons = 0;
  let swaps = 0;
  const t0 = now();

  for (let i = 0; i < n - 1; i++) {
    let swapped = false;
    for (let j = 0; j < n - 1 - i; j++) {
      comparisons++;
      if (compareFn(arr[j], arr[j + 1]) > 0) {
        const tmp = arr[j];
        arr[j] = arr[j + 1];
        arr[j + 1] = tmp;
        swaps++;
        swapped = true;
      }
    }
    if (!swapped) break;
  }

  return {
    result: arr,
    metrics: {
      algorithm: 'Bubble Sort',
      key: 'bubble',
      n,
      comparisons,
      swaps,
      timeMs: Number((now() - t0).toFixed(3)),
      complexity: 'O(n²) avg/worst, O(n) best · Space O(1) · Stable',
    },
  };
}

/**
 * 2. Merge Sort (Complex divide-and-conquer algorithm, guaranteed O(n log n)).
 *    Time: Best/Avg/Worst O(n log n) | Space: O(n) | Stable: Yes
 */
export function mergeSort(items, compareFn) {
  const n = items.length;
  let comparisons = 0;
  let writes = 0;
  const t0 = now();

  function sort(arr) {
    if (arr.length <= 1) return arr;
    const mid = arr.length >> 1;
    const left = sort(arr.slice(0, mid));
    const right = sort(arr.slice(mid));
    return merge(left, right);
  }

  function merge(left, right) {
    const out = [];
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      comparisons++;
      if (compareFn(left[i], right[j]) <= 0) {
        out.push(left[i++]);
      } else {
        out.push(right[j++]);
      }
      writes++;
    }
    while (i < left.length) {
      out.push(left[i++]);
      writes++;
    }
    while (j < right.length) {
      out.push(right[j++]);
      writes++;
    }
    return out;
  }

  const result = sort([...items]);
  return {
    result,
    metrics: {
      algorithm: 'Merge Sort',
      key: 'merge',
      n,
      comparisons,
      swaps: writes,
      timeMs: Number((now() - t0).toFixed(3)),
      complexity: 'O(n log n) all cases · Space O(n) · Stable',
    },
  };
}

/**
 * 3. Quick Sort (Alternative complex divide-and-conquer algorithm, median-of-three pivot).
 *    Time: Best/Avg O(n log n), Worst O(n^2) | Space: O(log n) | Stable: No
 */
export function quickSort(items, compareFn) {
  const arr = [...items];
  const n = arr.length;
  let comparisons = 0;
  let swaps = 0;
  const t0 = now();

  const swap = (i, j) => {
    if (i === j) return;
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
    swaps++;
  };

  function medianOfThree(lo, hi) {
    const mid = (lo + hi) >> 1;
    comparisons++;
    if (compareFn(arr[lo], arr[mid]) > 0) swap(lo, mid);
    comparisons++;
    if (compareFn(arr[lo], arr[hi]) > 0) swap(lo, hi);
    comparisons++;
    if (compareFn(arr[mid], arr[hi]) > 0) swap(mid, hi);
    return mid;
  }

  function partition(lo, hi) {
    const pivotIdx = medianOfThree(lo, hi);
    swap(pivotIdx, hi);
    const pivot = arr[hi];
    let i = lo;
    for (let j = lo; j < hi; j++) {
      comparisons++;
      if (compareFn(arr[j], pivot) <= 0) {
        swap(i, j);
        i++;
      }
    }
    swap(i, hi);
    return i;
  }

  // Iterative stack avoids call-stack overflow on large inputs
  const stack = n > 1 ? [[0, n - 1]] : [];
  while (stack.length) {
    const [lo, hi] = stack.pop();
    if (lo >= hi) continue;
    const p = partition(lo, hi);
    if (p - 1 - lo > hi - (p + 1)) {
      if (lo < p - 1) stack.push([lo, p - 1]);
      if (p + 1 < hi) stack.push([p + 1, hi]);
    } else {
      if (p + 1 < hi) stack.push([p + 1, hi]);
      if (lo < p - 1) stack.push([lo, p - 1]);
    }
  }

  return {
    result: arr,
    metrics: {
      algorithm: 'Quick Sort',
      key: 'quick',
      n,
      comparisons,
      swaps,
      timeMs: Number((now() - t0).toFixed(3)),
      complexity: 'O(n log n) avg, O(n²) worst · Space O(log n) · In-place',
    },
  };
}

export function buildStudentComparator(by = 'marks', order = 'desc') {
  const dir = order === 'asc' ? 1 : -1;
  const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  return (a, b) => {
    let diff = 0;
    if (by === 'marks') {
      const ma = typeof a.marks === 'number' ? a.marks : -Infinity;
      const mb = typeof b.marks === 'number' ? b.marks : -Infinity;
      diff = (ma - mb) * dir;
    } else if (by === 'id') {
      diff = cmpStr(String(a.id ?? ''), String(b.id ?? '')) * dir;
    } else if (by === 'name') {
      diff = foldText(a.name).localeCompare(foldText(b.name), 'vi') * dir;
    }
    if (diff !== 0) return diff;
    return cmpStr(String(a.id ?? ''), String(b.id ?? ''));
  };
}

export function sortStudents(items, { algorithm = 'merge', by = 'marks', order = 'desc' } = {}) {
  const cmp = buildStudentComparator(by, order);
  if (algorithm === 'bubble') return bubbleSort(items, cmp);
  if (algorithm === 'quick') return quickSort(items, cmp);
  return mergeSort(items, cmp);
}

/* ============================================================================
 * SEARCHING ALGORITHMS
 * ============================================================================ */

/**
 * 1. Linear Search (Basic algorithm).
 *    Scans all elements sequentially; works on unsorted lists and supports partial match on ID or Name.
 *    Time: O(n) | Space: O(1)
 */
export function linearSearch(items, query) {
  const q = foldText(query).trim();
  const t0 = now();
  let comparisons = 0;
  const matches = [];

  if (!q) {
    return {
      matches: [...items],
      metrics: {
        algorithm: 'Linear Search',
        key: 'linear',
        n: items.length,
        comparisons: 0,
        found: items.length,
        timeMs: 0,
        complexity: 'O(n) · Works on unsorted data · Partial ID/Name match',
      },
    };
  }

  for (let i = 0; i < items.length; i++) {
    comparisons++;
    const hay = foldText(`${items[i].id} ${items[i].name}`);
    if (hay.includes(q)) matches.push(items[i]);
  }

  return {
    matches,
    metrics: {
      algorithm: 'Linear Search',
      key: 'linear',
      n: items.length,
      comparisons,
      found: matches.length,
      timeMs: Number((now() - t0).toFixed(3)),
      complexity: 'O(n) · Works on unsorted data · Partial ID/Name match',
    },
  };
}

/**
 * 2. Binary Search by Student ID (Alternative complex algorithm).
 *    Requires data sorted by `id` ascending. If not already sorted, sorts a copy first via Merge Sort.
 *    Time: O(log n) search (+ O(n log n) if pre-sort needed) | Space: O(1) iterative search
 */
export function binarySearchById(items, targetId, { isSortedById = false } = {}) {
  const target = String(targetId ?? '').trim().toUpperCase();
  const t0 = now();

  if (!target) {
    return {
      matches: [...items],
      metrics: {
        algorithm: 'Binary Search (by ID)',
        key: 'binary',
        n: items.length,
        comparisons: 0,
        found: items.length,
        preSorted: false,
        timeMs: 0,
        complexity: 'O(log n) search · Requires sorted IDs · Exact ID match',
      },
    };
  }

  const ordered = isSortedById ? items : mergeSort(items, buildStudentComparator('id', 'asc')).result;
  let lo = 0;
  let hi = ordered.length - 1;
  let comparisons = 0;
  const matches = [];

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    comparisons++;
    const midId = String(ordered[mid].id ?? '').toUpperCase();
    if (midId === target) {
      matches.push(ordered[mid]);
      break;
    }
    if (midId < target) lo = mid + 1;
    else hi = mid - 1;
  }

  return {
    matches,
    metrics: {
      algorithm: 'Binary Search (by ID)',
      key: 'binary',
      n: items.length,
      comparisons,
      found: matches.length,
      preSorted: !isSortedById,
      timeMs: Number((now() - t0).toFixed(3)),
      complexity: 'O(log n) search · Requires sorted IDs · Exact ID match',
    },
  };
}

/* ============================================================================
 * EMPIRICAL BENCHMARK (Algorithm Effectiveness Evaluation)
 * ============================================================================ */

/** Deterministic PRNG (Mulberry32) so benchmarks are reproducible. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateSyntheticStudents(n, seed = 42) {
  const rand = mulberry32(seed);
  const out = [];
  for (let i = 1; i <= n; i++) {
    out.push({
      id: `SV${String(i).padStart(5, '0')}`,
      name: `Student ${i}`,
      marks: Math.round(rand() * 1000) / 100,
    });
  }
  return out;
}

/**
 * Compare Bubble Sort vs Merge Sort vs Quick Sort, and Linear Search vs Binary Search
 * across multiple dataset sizes.
 */
export function benchmarkAlgorithms(sizes = [100, 500, 1000, 2000]) {
  const cmpMarks = buildStudentComparator('marks', 'desc');
  const sortRows = [];
  const searchRows = [];

  for (const n of sizes) {
    const data = generateSyntheticStudents(n, 100 + n);
    const bubble = bubbleSort(data, cmpMarks).metrics;
    const merge = mergeSort(data, cmpMarks).metrics;
    const quick = quickSort(data, cmpMarks).metrics;
    sortRows.push({ n, bubble, merge, quick });

    // For search benchmark, search for a student near the end (worst-ish case) on a pre-sorted array
    const targetId = `SV${String(Math.floor(n * 0.87)).padStart(5, '0')}`;
    const linear = linearSearch(data, targetId).metrics;
    const binary = binarySearchById(data, targetId, { isSortedById: true }).metrics;
    searchRows.push({ n, targetId, linear, binary });
  }

  return { sortRows, searchRows };
}
