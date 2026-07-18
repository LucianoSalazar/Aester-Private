import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { buildSpokenResponse } from '../voice/voice-naturalizer.js';

const cases = [
  ['Orion, revisa Aester', 'full'],
  ['Orion, haz inspección completa', 'full'],
  ['Orion, busca bugs', 'bugs'],
  ['Orion, revisa memoria', 'memory'],
  ['Orion, revisa modelos', 'models'],
  ['Orion, revisa extensiones', 'extensions'],
  ['Orion, revisa por qué Aester responde mal', 'bugs'],
];

const results = [];
for (const [message, expectedScope] of cases) {
  const response = await handleAesterChat(message, { voiceMode: true });
  const spokenResponse = buildSpokenResponse(response.text, { voiceMode: true });
  assert.equal(response.route?.kind, 'orion_command', message);
  assert.equal(response.route?.data?.scope, expectedScope, message);
  assert.ok(response.text?.trim(), `${message}: respuesta vacia`);
  assert.ok(spokenResponse?.trim(), `${message}: spokenResponse vacio`);
  assert.doesNotMatch(response.text, /Datos de Orion|orion_bridge|\{\s*"|scope interno/i);
  results.push({
    message,
    scope: response.route.data.scope,
    model: response.model,
    provider: response.provider,
    fallbackUsed: response.fallback_used,
    text: response.text,
    spokenResponse,
  });
}

console.log(JSON.stringify(results, null, 2));
