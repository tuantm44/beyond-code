// Abstract Data Type (ADT): StudentListADT for Soft Development ABK.
// Encapsulates class capacity, student records, CRUD operations, and explicit Sort/Search algorithms.
// Pure ESM — shared between Agent (Node.js) and Web UI (browser).
import { normalizeStudent, validateStudentInput } from './schema.js';
import { computeAll } from './grading.js';
import { sortStudents, linearSearch, binarySearchById } from './algorithms.js';

export class StudentListADT {
  #items = [];
  #capacity;
  #schema;
  #grading;

  constructor({ students = [], capacity = 30, schema, grading }) {
    this.#schema = schema;
    this.#grading = grading;
    this.#capacity = Math.max(1, Math.floor(Number(capacity) || schema?.defaultClassSize || 30));
    this.#items = students.map((s) => normalizeStudent(s, schema));
  }

  get capacity() {
    return this.#capacity;
  }

  size() {
    return this.#items.length;
  }

  isFull() {
    return this.#items.length >= this.#capacity;
  }

  remainingSlots() {
    return Math.max(0, this.#capacity - this.#items.length);
  }

  setCapacity(newCapacity) {
    const cap = Math.floor(Number(newCapacity));
    if (!Number.isFinite(cap) || cap < 1) {
      return { ok: false, errors: ['Number of students in class must be a positive integer (>= 1).'] };
    }
    if (cap < this.#items.length) {
      return {
        ok: false,
        errors: [`Cannot set class size to ${cap} while ${this.#items.length} students are already enrolled.`],
      };
    }
    this.#capacity = cap;
    return { ok: true, capacity: this.#capacity };
  }

  add(rawStudent) {
    if (this.isFull()) {
      return {
        ok: false,
        errors: [`Class is full (${this.#items.length}/${this.#capacity}). Increase class size to add more students.`],
      };
    }
    const student = normalizeStudent(rawStudent, this.#schema);
    const existingIds = this.#items.map((x) => x.id);
    const errors = validateStudentInput(student, this.#schema, existingIds);
    if (errors.length) return { ok: false, errors };
    this.#items.push(student);
    return { ok: true, student };
  }

  edit(originalId, rawStudent) {
    const idx = this.#items.findIndex((x) => x.id === originalId);
    if (idx < 0) return { ok: false, errors: [`Student "${originalId}" not found.`] };
    const student = normalizeStudent(rawStudent, this.#schema);
    const otherIds = this.#items.filter((x) => x.id !== originalId).map((x) => x.id);
    const errors = validateStudentInput(student, this.#schema, otherIds);
    if (errors.length) return { ok: false, errors };
    this.#items[idx] = student;
    return { ok: true, student };
  }

  delete(id) {
    const before = this.#items.length;
    this.#items = this.#items.filter((x) => x.id !== id);
    return { ok: this.#items.length < before };
  }

  getById(id) {
    return this.#items.find((x) => x.id === id) ?? null;
  }

  toRawArray() {
    return this.#items.map(({ id, name, marks }) => ({ id, name, marks }));
  }

  toRankedArray() {
    return computeAll(this.#items, this.#grading);
  }

  /** Apply an explicit sorting algorithm (merge | quick | bubble) and return sorted students + metrics. */
  sort({ algorithm = 'merge', by = 'marks', order = 'desc' } = {}) {
    const ranked = this.toRankedArray();
    return sortStudents(ranked, { algorithm, by, order });
  }

  /** Apply an explicit searching algorithm (linear | binary) and return matches + metrics. */
  search(query, { algorithm = 'linear', list = null } = {}) {
    const source = list ?? this.toRankedArray();
    if (algorithm === 'binary') return binarySearchById(source, query);
    return linearSearch(source, query);
  }
}
