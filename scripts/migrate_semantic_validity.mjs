import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEMORY_DIR = process.env.AESTER_MEMORY_DIR
  ? path.resolve(process.env.AESTER_MEMORY_DIR)
  : path.join(ROOT, 'data', 'aester', 'memory');
const FACTS_FILE = path.join(MEMORY_DIR, 'facts.jsonl');
const apply = process.argv.includes('--apply');

function fold(text = '') {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function inferKey(row) {
  if (row.semantic_key) return row.semantic_key;
  const identity = row.title || row.project || row.field || row.tags?.[0] || row.summary || row.content || 'general';
  const compact = fold(identity).split(/\W+/).filter(Boolean).slice(0, 8).join('-');
  return `${row.type || 'episodic'}.${compact || 'general'}`;
}

const raw = await readFile(FACTS_FILE, 'utf8');
const rows = raw.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
let changed = 0;
const migrated = rows.map((row) => {
  const created = row.created_at || row.updated_at || new Date().toISOString();
  const next = {
    ...row,
    valid_from: row.valid_from || created,
    valid_until: row.valid_until || null,
    semantic_key: inferKey(row),
    last_confirmed_at: row.last_confirmed_at || created,
    review_status: row.review_status || 'current',
  };
  if (JSON.stringify(next) !== JSON.stringify(row)) changed += 1;
  return next;
});

let backup = null;
if (apply && changed) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(MEMORY_DIR, '_migration_backups', `pre-semantic-validity-${stamp}`);
  await mkdir(backupDir, { recursive: true });
  backup = path.join(backupDir, 'facts.jsonl');
  await copyFile(FACTS_FILE, backup);
  await writeFile(FACTS_FILE, `${migrated.map((row) => JSON.stringify(row)).join('\n')}\n`, 'utf8');
}

console.log(JSON.stringify({ ok: true, mode: apply ? 'apply' : 'dry-run', total: rows.length, changed, backup }, null, 2));
