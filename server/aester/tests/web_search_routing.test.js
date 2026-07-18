import assert from 'node:assert/strict';
import { classifyConversationIntent } from '../conversation/intent_router.js';
import { shouldUseWebSearch } from '../tools/n8n_web_search.js';

function shouldSearch(message) {
  return shouldUseWebSearch(message, classifyConversationIntent(message));
}

assert.equal(shouldSearch('Busca noticias importantes de Chile hoy.'), true);
assert.equal(shouldSearch('Investiga la Ley Nain-Retamal.'), true);
assert.equal(shouldSearch('Buscame fuentes sobre trasplantes en Chile.'), true);
assert.equal(shouldSearch('Que paso hoy con inteligencia artificial?'), true);
assert.equal(shouldSearch('Verifica si esto es cierto.'), true);
assert.equal(shouldSearch('Dame datos actuales sobre donacion de organos.'), true);

assert.equal(shouldSearch('sabes quien soy?'), false);
assert.equal(shouldSearch('eres mi amigo?'), false);
assert.equal(shouldSearch('pon De musica ligera en Spotify'), false);
assert.equal(shouldSearch('abre YouTube y busca De musica ligera'), false);
assert.equal(shouldSearch('crea un Word que diga: prueba web search'), false);
assert.equal(shouldSearch('responde solo con listo'), false);
assert.equal(shouldSearch('busca en memoria lo que dije ayer'), false);

console.log('web search routing tests ok');
