# 🎓 Soft Development ABK — Student Management System (ADT, Algorithms & Agent/Skill/Harness)

Node.js web application (**zero external dependencies**, Node ≥ 18) implementing **Abstract Data Types (ADT)**, **Sorting & Searching Algorithms** with empirical evaluation, wrapped in an **Agent / Skill / Harness** verification architecture.

## Quick Start

```powershell
cd c:\Users\buith\Documents\workshop
node harness/run.js --input demo/students.sample.json   # Agent + Harness -> publish JSON & Web data
node server.js                                           # open http://localhost:3000
node --test                                              # run 13 unit & integration tests
```

## Requirements Coverage (Soft Development ABK)

- **Student Input Fields:** Student ID (`id`), Student's Full Name (`name`), Marks (`marks` in `[0.0, 10.0]`).
- **Class Size Management:** User can set and update the **number of students in the class to manage** (`classSize`), enforced by `StudentListADT`.
- **5-Tier Student Ranking Table** (defined in `skills/student-grading-rules/SKILL.md`):
  - `[0 – 5.0)` → **Fail**
  - `[5.0 – 6.5)` → **Medium**
  - `[6.5 – 7.5)` → **Good**
  - `[7.5 – 9.0)` → **Very Good**
  - `[9.0 – 10.0]` → **Excellent**
- **Operations via ADT & Explicit Algorithms:**
  - **Add / Edit / Delete** via `StudentListADT` (`agent/core/studentAdt.js`).
  - **Sort:** Merge Sort ($O(n \log n)$, stable — primary), Quick Sort ($O(n \log n)$ avg, in-place — alternative), Bubble Sort ($O(n^2)$ — basic baseline).
  - **Search:** Linear Search ($O(n)$, partial ID/Name match on unsorted data) & Binary Search ($O(\log n)$, exact ID lookup on sorted data).
- **Algorithm Evaluation & Alternative Comparison:** Live telemetry (comparisons, swaps/writes, ms) on every sort/search + built-in **Run Benchmark** button comparing all algorithms across $N = 100, 500, 1000, 2000$.
- **Agent / Skill / Harness:**
  - `skills/` — single source of truth for schema, ranking table, and self-healing policies.
  - `agent/` — normalizes, self-heals on Harness feedback, ranks with Merge Sort, publishes JSON.
  - `harness/` — independent hard validation, `MAX_RETRIES = 2` loop guard, trace logs in `harness/logs/`.
