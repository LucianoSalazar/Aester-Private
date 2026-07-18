import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = process.cwd();
const databaseRoots = [path.join(root, 'data'), path.join(root, 'runtime')];
const textRoots = [path.join(root, 'server', 'aester'), path.join(root, 'src'), path.join(root, 'data', 'aester', 'memory'), path.join(root, 'index.html')];
const databaseExtensions = new Set(['.db', '.sqlite', '.sqlite3']);
const textExtensions = new Set(['.js', '.mjs', '.json', '.jsonl', '.html']);
const terms = ['Maximo', 'Máximo'];
const excludedDirectoryNames = new Set(['_deprecated', '_migration_backups', 'backups', 'node_modules', 'tests']);

async function walkDatabases(directory, rows = []) {
  try {
    await access(directory);
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) await walkDatabases(fullPath, rows);
      else if (databaseExtensions.has(path.extname(entry.name).toLowerCase())) rows.push(fullPath);
    }
  } catch {}
  return rows;
}

async function walkTextFiles(target, rows = []) {
  try {
    const entries = await readdir(target, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && excludedDirectoryNames.has(entry.name)) continue;
      const fullPath = path.join(target, entry.name);
      if (entry.isDirectory()) await walkTextFiles(fullPath, rows);
      else if (textExtensions.has(path.extname(entry.name).toLowerCase()) && !/\.bak\b|\.backup\b/i.test(entry.name)) rows.push(fullPath);
    }
  } catch {
    if (textExtensions.has(path.extname(target).toLowerCase())) rows.push(target);
  }
  return rows;
}

async function auditTextFile(file) {
  const relative = path.relative(root, file).replaceAll('\\', '/');
  if (relative === 'config/identity.json') return [];
  const lines = (await readFile(file, 'utf8')).split(/\r?\n/);
  const matches = [];
  lines.forEach((line, index) => {
    if (/\b(?:Maximo|Máximo)\s*,/.test(line)) matches.push({ file: relative, line: index + 1, kind: 'forbidden_vocative', text: line.trim().slice(0, 240) });
    if (relative !== 'data/aester/memory/conversation_recent.json' && /\b(?:Luciano|Lucho)\b/.test(line)) {
      matches.push({ file: relative, line: index + 1, kind: 'identity_outside_registry', text: line.trim().slice(0, 240) });
    }
  });
  return matches;
}

function quoteIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function auditDatabase(file) {
  const database = new DatabaseSync(file, { readOnly: true });
  const matches = [];
  try {
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
    for (const { name: table } of tables) {
      const columns = database.prepare(`PRAGMA table_info(${quoteIdentifier(table)})`).all();
      for (const column of columns) {
        const type = String(column.type || '').toUpperCase();
        if (type && !/CHAR|CLOB|TEXT|JSON/.test(type)) continue;
        for (const term of terms) {
          const sql = `SELECT ${quoteIdentifier(column.name)} AS value FROM ${quoteIdentifier(table)} WHERE ${quoteIdentifier(column.name)} LIKE ? LIMIT 25`;
          for (const row of database.prepare(sql).all(`%${term}%`)) {
            matches.push({ table, column: column.name, value: String(row.value || '').slice(0, 300) });
          }
        }
      }
    }
  } finally {
    database.close();
  }
  return matches;
}

const databases = [...new Set((await Promise.all(databaseRoots.map((directory) => walkDatabases(directory)))).flat())];
const report = databases.map((file) => ({
  file: path.relative(root, file),
  matches: auditDatabase(file),
}));
const textFiles = [...new Set((await Promise.all(textRoots.map((target) => walkTextFiles(target)))).flat())];
const textMatches = (await Promise.all(textFiles.map((file) => auditTextFile(file)))).flat();
const output = {
  generated_at: new Date().toISOString(),
  databases: report,
  text_matches: textMatches,
  match_count: report.reduce((total, item) => total + item.matches.length, 0) + textMatches.length,
};
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
if (output.match_count > 0) process.exitCode = 1;
