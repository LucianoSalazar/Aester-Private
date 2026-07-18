import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const mode = process.argv.includes('--check') ? 'check' : process.argv.includes('--apply') ? 'apply' : '';
if (!mode) throw new Error('Use --check or --apply');

const credentialsRoot = process.env.AESTER_N8N_CREDENTIALS_ROOT || path.join(
  process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
  'npm',
  'node_modules',
  'n8n',
  'node_modules',
  'n8n-nodes-base',
  'dist',
  'credentials',
);

const definitions = new Map([
  ['GmailOAuth2Api.credentials.js', [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.compose',
  ]],
  ['GoogleDocsOAuth2Api.credentials.js', [
    'https://www.googleapis.com/auth/documents',
    'https://www.googleapis.com/auth/drive.file',
  ]],
  ['GoogleCalendarOAuth2Api.credentials.js', [
    'https://www.googleapis.com/auth/calendar.events',
  ]],
  ['GoogleDriveOAuth2Api.credentials.js', [
    'https://www.googleapis.com/auth/drive.metadata.readonly',
    'https://www.googleapis.com/auth/drive.file',
  ]],
]);

function scopesBlock(scopes, newline) {
  return ['const scopes = [', ...scopes.map((scope) => `    '${scope}',`), '];'].join(newline);
}

const pending = [];
for (const [fileName, expectedScopes] of definitions) {
  const filePath = path.join(credentialsRoot, fileName);
  if (!fs.existsSync(filePath)) throw new Error(`n8n credential definition missing: ${fileName}`);
  const source = fs.readFileSync(filePath, 'utf8');
  const match = source.match(/const scopes = \[[\s\S]*?\r?\n\];/);
  if (!match) throw new Error(`n8n scopes block missing: ${fileName}`);
  const currentScopes = [...match[0].matchAll(/'([^']+)'/g)].map((item) => item[1]);
  if (JSON.stringify(currentScopes) !== JSON.stringify(expectedScopes)) {
    pending.push({ fileName, filePath, source, block: match[0], expectedScopes });
  }
}

if (mode === 'check') {
  console.log(JSON.stringify({ ok: pending.length === 0, checked: definitions.size, drifted: pending.length }));
  process.exitCode = pending.length === 0 ? 0 : 2;
} else if (pending.length === 0) {
  console.log(JSON.stringify({ ok: true, checked: definitions.size, changed: 0 }));
} else {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const backupRoot = process.env.AESTER_SECURE_BACKUP_ROOT || path.join(os.homedir(), '.aester-secure-backups');
  const backupDir = path.join(backupRoot, `n8n_scope_enforcement_${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });
  for (const item of pending) {
    fs.copyFileSync(item.filePath, path.join(backupDir, item.fileName));
    const newline = item.source.includes('\r\n') ? '\r\n' : '\n';
    const updated = item.source.replace(item.block, scopesBlock(item.expectedScopes, newline));
    fs.writeFileSync(item.filePath, updated, 'utf8');
  }
  console.log(JSON.stringify({ ok: true, checked: definitions.size, changed: pending.length, backup: backupDir }));
}
