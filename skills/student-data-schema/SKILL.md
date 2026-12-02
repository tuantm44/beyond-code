---
name: student-data-schema
version: 2.0.0
description: Soft Development ABK — Student ADT data schema (id, name, marks, ranking, position), validation bounds, sanitization, class capacity, and self-healing policies.
---

# Skill: Student Data Schema & Self-Healing Policies (Soft Development ABK)

## 1. Canonical Student Record (ADT Output)

```jsonc
{
  "id":       "SV001",          // string, unique Student ID
  "name":     "Nguyễn Văn An",  // string, normalized full name
  "marks":    8.5,              // number in [0.0, 10.0], rounded to 2 decimals
  "ranking":  "Very Good",      // Fail | Medium | Good | Very Good | Excellent
  "position": 1                 // integer >= 1 (competition rank)
}
```

No extra internal fields may leak into published output.

## 2. Normalization Rules

| Field   | Normalization |
|---------|---------------|
| `id`    | `trim` → remove spaces → UPPERCASE. Must match `^[A-Z0-9_-]{3,16}$`. |
| `name`  | Unicode NFC → strip HTML tags → strip unsafe characters → collapse spaces → Title Case (`vi` locale). Length `2..80`, letters/spaces/`.`/`-` only. |
| `marks` | Accept number or numeric string (`"8,5"` → `8.5`), rounded to at most 2 decimals. Must be finite in `[0, 10]`. |

## 3. Hard Constraints

- Student list must be **non-empty** when publishing.
- `id` must be **unique** after normalization.
- `marks` must be a finite number in `[0, 10]`.
- If `classSize` (max number of students in the class) is specified, `students.length <= classSize`.
- `ranking` and `position` must match `student-grading-rules`.

## 4. Data Safety

- Strip HTML tags and unsafe control/injection characters from all string fields.
- Web UI always renders text nodes safely (no `innerHTML` on user data).
- Never overwrite published data when Harness validation **FAILS**.
- Rejected records are logged in `rejected` with explicit reason codes.

## 5. Self-Healing Policies (`repairPolicies`)

| Error Code           | Policy          | Action |
|----------------------|-----------------|--------|
| `DUPLICATE_ID`       | `keep-last`     | Keep the latest record with that `id`; earlier duplicates go to `rejected`. |
| `MARKS_OUT_OF_RANGE` | `clamp`         | Clamp `marks` into `[0, 10]`. |
| `MARKS_NOT_NUMBER`   | `reject-record` | Reject record. |
| `MISSING_MARKS`      | `reject-record` | Reject record. |
| `INVALID_ID`         | `reject-record` | Reject record. |
| `INVALID_NAME`       | `reject-record` | Reject record. |
| `MARKS_NOT_ROUNDED`, `RANKING_MISMATCH`, `POSITION_ORDER`, `POSITION_MISMATCH`, `SCHEMA_FIELD` | `recompute` | Recompute strictly using `student-grading-rules`. |
| `CAPACITY_EXCEEDED`  | `truncate`      | Trim excess records beyond `classSize` into `rejected`. |
| `EMPTY_LIST`, `NOT_ARRAY` | `none`     | Non-recoverable; Harness stops immediately. |

## Machine-Readable Config

```json skill-config
{
  "fields": ["id", "name", "marks", "ranking", "position"],
  "id": { "pattern": "^[A-Z0-9_-]{3,16}$" },
  "name": { "minLength": 2, "maxLength": 80, "pattern": "^[\\p{L}][\\p{L} .-]*$" },
  "marks": { "min": 0, "max": 10, "maxDecimals": 2 },
  "defaultClassSize": 30,
  "repairPolicies": {
    "DUPLICATE_ID": "keep-last",
    "MARKS_OUT_OF_RANGE": "clamp",
    "MARKS_NOT_NUMBER": "reject-record",
    "MISSING_MARKS": "reject-record",
    "INVALID_ID": "reject-record",
    "INVALID_NAME": "reject-record",
    "MARKS_NOT_ROUNDED": "recompute",
    "RANKING_MISMATCH": "recompute",
    "POSITION_ORDER": "recompute",
    "POSITION_MISMATCH": "recompute",
    "SCHEMA_FIELD": "recompute",
    "CAPACITY_EXCEEDED": "truncate",
    "EMPTY_LIST": "none",
    "NOT_ARRAY": "none"
  }
}
```
