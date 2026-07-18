import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { MEMORY_DIR } from '../memory.js';

export const EXECUTIVE_DB = process.env.AESTER_EXECUTIVE_DB
  ? path.resolve(process.env.AESTER_EXECUTIVE_DB)
  : path.join(MEMORY_DIR, 'executive_memory.sqlite');

const VALID_TASK_STATUS = new Set(['active', 'paused', 'completed', 'failed']);
const VALID_STEP_STATUS = new Set(['pending', 'running', 'completed', 'failed', 'blocked']);

function nowIso() {
  return new Date().toISOString();
}

function json(value, fallback) {
  return JSON.stringify(value ?? fallback);
}

function parseJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

let database;

export function getExecutiveDatabase() {
  if (database) return database;
  mkdirSync(path.dirname(EXECUTIVE_DB), { recursive: true });
  database = new DatabaseSync(EXECUTIVE_DB);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS working_memory (
      id TEXT PRIMARY KEY,
      task_id TEXT,
      current_focus TEXT NOT NULL DEFAULT '',
      context_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'paused', 'completed', 'failed')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_working_memory_task
      ON working_memory(task_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS task_state (
      id TEXT PRIMARY KEY,
      objective TEXT NOT NULL,
      remaining_json TEXT NOT NULL DEFAULT '[]',
      decisions_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'paused', 'completed', 'failed')),
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_task_state_status
      ON task_state(status, updated_at DESC);

    CREATE TABLE IF NOT EXISTS task_steps (
      task_id TEXT NOT NULL,
      step_index INTEGER NOT NULL,
      attempt INTEGER NOT NULL DEFAULT 0,
      tool_name TEXT NOT NULL,
      input_json TEXT NOT NULL DEFAULT '{}',
      output_json TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'completed', 'failed', 'blocked')),
      error TEXT,
      started_at TEXT,
      completed_at TEXT,
      PRIMARY KEY (task_id, step_index, attempt),
      FOREIGN KEY (task_id) REFERENCES task_state(id) ON DELETE CASCADE
    );
  `);
  return database;
}

export function closeExecutiveDatabase() {
  if (!database) return;
  database.close();
  database = undefined;
}

export function upsertWorkingMemory(input = {}) {
  const db = getExecutiveDatabase();
  const id = input.id || input.task_id || `work-${randomUUID()}`;
  const now = nowIso();
  const status = VALID_TASK_STATUS.has(input.status) ? input.status : 'active';
  db.prepare(`
    INSERT INTO working_memory
      (id, task_id, current_focus, context_json, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      task_id = excluded.task_id,
      current_focus = excluded.current_focus,
      context_json = excluded.context_json,
      status = excluded.status,
      updated_at = excluded.updated_at
  `).run(id, input.task_id || null, input.current_focus || '', json(input.context, {}), status, now, now);
  return getWorkingMemory(id);
}

export function getWorkingMemory(id) {
  const row = getExecutiveDatabase().prepare('SELECT * FROM working_memory WHERE id = ?').get(id);
  return row ? { ...row, context: parseJson(row.context_json, {}) } : null;
}

export function createTaskState(input = {}) {
  const db = getExecutiveDatabase();
  const id = input.id || `task-${randomUUID()}`;
  const now = nowIso();
  const status = VALID_TASK_STATUS.has(input.status) ? input.status : 'active';
  db.prepare(`
    INSERT INTO task_state
      (id, objective, remaining_json, decisions_json, status, error, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(input.objective || '').trim(),
    json(input.remaining, []),
    json(input.decisions, []),
    status,
    input.error || null,
    now,
    now,
  );
  return getTaskState(id);
}

export function updateTaskState(id, updates = {}) {
  const current = getTaskState(id);
  if (!current) return null;
  const status = VALID_TASK_STATUS.has(updates.status) ? updates.status : current.status;
  getExecutiveDatabase().prepare(`
    UPDATE task_state SET
      objective = ?, remaining_json = ?, decisions_json = ?, status = ?, error = ?, updated_at = ?
    WHERE id = ?
  `).run(
    updates.objective ?? current.objective,
    json(updates.remaining ?? current.remaining, []),
    json(updates.decisions ?? current.decisions, []),
    status,
    updates.error ?? current.error,
    nowIso(),
    id,
  );
  return getTaskState(id);
}

export function getTaskState(id) {
  const row = getExecutiveDatabase().prepare('SELECT * FROM task_state WHERE id = ?').get(id);
  return row ? {
    ...row,
    remaining: parseJson(row.remaining_json, []),
    decisions: parseJson(row.decisions_json, []),
  } : null;
}

export function listTaskStates({ status, limit = 50 } = {}) {
  const safeLimit = Math.max(1, Math.min(Number(limit || 50), 200));
  const rows = status
    ? getExecutiveDatabase().prepare('SELECT * FROM task_state WHERE status = ? ORDER BY updated_at DESC LIMIT ?').all(status, safeLimit)
    : getExecutiveDatabase().prepare('SELECT * FROM task_state ORDER BY updated_at DESC LIMIT ?').all(safeLimit);
  return rows.map((row) => ({
    ...row,
    remaining: parseJson(row.remaining_json, []),
    decisions: parseJson(row.decisions_json, []),
  }));
}

export function recordTaskStep(input = {}) {
  const db = getExecutiveDatabase();
  const status = VALID_STEP_STATUS.has(input.status) ? input.status : 'pending';
  const startedAt = input.started_at || (status === 'running' ? nowIso() : null);
  const completedAt = input.completed_at || (['completed', 'failed', 'blocked'].includes(status) ? nowIso() : null);
  db.prepare(`
    INSERT INTO task_steps
      (task_id, step_index, attempt, tool_name, input_json, output_json, status, error, started_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(task_id, step_index, attempt) DO UPDATE SET
      output_json = excluded.output_json,
      status = excluded.status,
      error = excluded.error,
      started_at = COALESCE(excluded.started_at, task_steps.started_at),
      completed_at = excluded.completed_at
  `).run(
    input.task_id,
    Number(input.step_index || 0),
    Number(input.attempt || 0),
    input.tool_name || 'unknown',
    json(input.input, {}),
    input.output === undefined ? null : json(input.output, null),
    status,
    input.error || null,
    startedAt,
    completedAt,
  );
  return listTaskSteps(input.task_id).find((row) => row.step_index === Number(input.step_index || 0) && row.attempt === Number(input.attempt || 0));
}

export function listTaskSteps(taskId) {
  return getExecutiveDatabase()
    .prepare('SELECT * FROM task_steps WHERE task_id = ? ORDER BY step_index, attempt')
    .all(taskId)
    .map((row) => ({
      ...row,
      input: parseJson(row.input_json, {}),
      output: parseJson(row.output_json, null),
    }));
}

export function getExecutiveSchema() {
  return getExecutiveDatabase()
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name IN ('working_memory', 'task_state', 'task_steps') ORDER BY name")
    .all();
}
