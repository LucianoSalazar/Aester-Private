import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backupsRoot = path.join(root, 'integrations', 'n8n_backups');
const backupDirs = fs.readdirSync(backupsRoot)
  .filter((name) => name.startsWith('pre_codex_recovery_'))
  .sort()
  .reverse();
const source = backupDirs
  .map((dir) => path.join(backupsRoot, dir, 'aeccb8e4-0c68-4fe7-8f70-1af0835be4d9.json'))
  .find((file) => fs.existsSync(file));
if (!source) throw new Error('No se encontro el respaldo del workflow paralelo');

const workflow = JSON.parse(fs.readFileSync(source, 'utf8'));
workflow.name = '[ARCHIVED] Aester Action Orchestrator (Antigravity)';
workflow.description = 'Archivado tras la recuperacion Codex. No publicar: sus funciones viven en Aester Main Orchestrator.';
workflow.active = false;
delete workflow.activeVersionId;
delete workflow.versionId;
const outputDir = path.join(root, 'integrations', 'n8n_archived');
fs.mkdirSync(outputDir, { recursive: true });
const output = path.join(outputDir, 'antigravity_action_orchestrator.json');
fs.writeFileSync(output, `${JSON.stringify(workflow, null, 2)}\n`, 'utf8');
console.log(`Generated ${output}`);
