import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const output = path.resolve(process.argv.find((arg) => arg.startsWith('--output='))?.slice(9) || 'backups/ollama/pre-phase4');
const models = ['aester-fast:latest', 'aester-normal:latest', 'aester-creative:latest', 'aester-code:latest'];
await mkdir(output, { recursive: true });
for (const model of models) {
  const body = execFileSync('ollama', ['show', model, '--modelfile'], { encoding: 'utf8', windowsHide: true });
  const name = model.replace(/[:/\\]/g, '_');
  await writeFile(path.join(output, `${name}.Modelfile`), body, 'utf8');
}
console.log(JSON.stringify({ ok: true, output, models }, null, 2));
