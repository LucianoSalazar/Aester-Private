import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEMORY_DIR = process.env.AESTER_MEMORY_DIR
  ? path.resolve(process.env.AESTER_MEMORY_DIR)
  : path.join(ROOT, 'data', 'aester', 'memory');
const FACTS_FILE = path.join(MEMORY_DIR, 'facts.jsonl');
const apply = process.argv.includes('--apply');
const monthArgument = process.argv.find((arg) => arg.startsWith('--months='));
const months = Math.max(1, Number(monthArgument?.split('=')[1] || 6));
const cutoff = new Date();
cutoff.setUTCMonth(cutoff.getUTCMonth() - months);

function fold(text = '') {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function overlaps(left, right) {
  const startA = new Date(left.valid_from || left.created_at || 0).getTime();
  const startB = new Date(right.valid_from || right.created_at || 0).getTime();
  const endA = left.valid_until ? new Date(left.valid_until).getTime() : Infinity;
  const endB = right.valid_until ? new Date(right.valid_until).getTime() : Infinity;
  return startA <= endB && startB <= endA;
}

const raw = await readFile(FACTS_FILE, 'utf8');
const rows = raw.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
const semantic = rows.filter((row) => row.active !== false && row.type !== 'episodic' && row.type !== 'working');
const groups = new Map();
for (const row of semantic) {
  const key = row.semantic_key || `${row.type}.general`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(row);
}

const contradictions = [];
for (const [semanticKey, items] of groups) {
  for (let left = 0; left < items.length; left += 1) {
    for (let right = left + 1; right < items.length; right += 1) {
      if (fold(items[left].content) !== fold(items[right].content) && overlaps(items[left], items[right])) {
        contradictions.push({
          semantic_key: semanticKey,
          left: { id: items[left].id, value: items[left].content },
          right: { id: items[right].id, value: items[right].content },
        });
      }
    }
  }
}

let markedForReview = 0;
const audited = rows.map((row) => {
  if (row.active === false || row.type === 'episodic' || row.type === 'working') return row;
  const confirmed = new Date(row.last_confirmed_at || row.valid_from || row.created_at || 0);
  if (Number.isFinite(confirmed.getTime()) && confirmed < cutoff && row.review_status !== 'review') {
    markedForReview += 1;
    return { ...row, review_status: 'review', review_reason: `unconfirmed_${months}_months`, updated_at: new Date().toISOString() };
  }
  return row;
});

let backup = null;
if (apply && markedForReview) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(MEMORY_DIR, '_migration_backups', `pre-semantic-audit-${stamp}`);
  await mkdir(backupDir, { recursive: true });
  backup = path.join(backupDir, 'facts.jsonl');
  await copyFile(FACTS_FILE, backup);
  await writeFile(FACTS_FILE, `${audited.map((row) => JSON.stringify(row)).join('\n')}\n`, 'utf8');
}

console.log(JSON.stringify({
  ok: true,
  mode: apply ? 'apply' : 'dry-run',
  months,
  cutoff: cutoff.toISOString(),
  semantic_entries: semantic.length,
  contradiction_count: contradictions.length,
  contradictions,
  marked_for_review: markedForReview,
  backup,
}, null, 2));
