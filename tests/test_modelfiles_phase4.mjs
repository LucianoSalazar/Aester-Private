import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const expected = {
  'ollama/Modelfile.aester-fast': 'FROM qwen2.5:1.5b',
  'ollama/Modelfile.aester-normal': 'FROM qwen2.5:3b',
  'ollama/Modelfile.aester-creative': 'FROM qwen2.5:3b',
  'ollama/Modelfile.aester-code': 'FROM qwen2.5-coder:3b',
};

for (const [file, base] of Object.entries(expected)) {
  const body = await readFile(file, 'utf8');
  assert.ok(body.includes(base), `${file} must use ${base}`);
  assert.ok(!/think\s*:\s*false/i.test(body), `${file} must not rely on ineffective think:false`);
  if (/FROM\s+qwen3/i.test(body)) assert.ok(body.includes('/no_think'), `${file} Qwen3 requires /no_think`);
  assert.match(body, /PARAMETER\s+num_ctx\s+\d+/);
  assert.match(body, /PARAMETER\s+num_predict\s+\d+/);
}

console.log(JSON.stringify({ ok: true, modelfiles: Object.keys(expected).length, qwen3_affected: 0 }));
