---
name: student-grading-rules
version: 2.0.0
description: Soft Development ABK — Student Ranking Table (5 tiers: Fail, Medium, Good, Very Good, Excellent) and deterministic sorting/ranking rules.
---

# Skill: Student Ranking & Algorithm Rules (Soft Development ABK)

This skill is the **single source of truth** for student ranking classification and
ordering. Both the Agent and Harness load the `skill-config` block below.

## 1. Student Marks (`marks`)

- Each student has a single numeric mark in the closed interval `[0.0, 10.0]`.
- Rounded to **2 decimal places** using safe half-up rounding (`7.495 → 7.50`).

## 2. Student Ranking Table (`ranking`)

Evaluated on the rounded `marks` value:

| Marks Interval | Ranking     |
|----------------|-------------|
| `[0 – 5.0)`    | `Fail`      |
| `[5.0 – 6.5)`  | `Medium`    |
| `[6.5 – 7.5)`  | `Good`      |
| `[7.5 – 9.0)`  | `Very Good` |
| `[9.0 – 10.0]` | `Excellent` |

## 3. Sorting & Competition Position (`position`)

1. Default ordering: `marks` **descending**, tie-broken by `id` **ascending** (deterministic).
2. Equal rounded `marks` share the same `position` using *standard competition ranking* (`1, 2, 2, 4`).
3. Supported explicit sorting algorithms:
   - **Merge Sort** — $O(n \log n)$ worst/average/best, stable (primary complex algorithm).
   - **Quick Sort** — $O(n \log n)$ average, $O(n^2)$ worst-case, in-place (alternative complex algorithm).
   - **Bubble Sort** — $O(n^2)$ average/worst, $O(n)$ best with early-exit (basic baseline algorithm).
4. Supported explicit searching algorithms:
   - **Linear Search** — $O(n)$, works on unsorted arrays, supports partial match by ID or Name.
   - **Binary Search** — $O(\log n)$, requires array sorted by `id` ascending (alternative fast lookup for exact ID).

## Machine-Readable Config

```json skill-config
{
  "marks": { "min": 0, "max": 10, "decimals": 2, "rounding": "half-up" },
  "rankingTable": [
    { "label": "Excellent", "min": 9.0, "max": 10.0, "inclusiveMax": true },
    { "label": "Very Good", "min": 7.5, "max": 9.0,  "inclusiveMax": false },
    { "label": "Good",      "min": 6.5, "max": 7.5,  "inclusiveMax": false },
    { "label": "Medium",    "min": 5.0, "max": 6.5,  "inclusiveMax": false },
    { "label": "Fail",      "min": 0.0, "max": 5.0,  "inclusiveMax": false }
  ],
  "ordering": { "order": "marks-desc", "tieMode": "competition", "tieDisplayOrder": "id-asc" },
  "algorithms": {
    "sort": ["merge", "quick", "bubble"],
    "search": ["linear", "binary"]
  }
}
```
