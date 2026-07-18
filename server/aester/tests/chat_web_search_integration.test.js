import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';

let called = false;
const success = await handleAesterChat('busca noticias importantes de Chile hoy', {
  webSearchClient: {
    async searchWeb(query) {
      called = true;
      assert.equal(query, 'busca noticias importantes de Chile hoy');
      return {
        ok: true,
        status: 'success',
        provider: 'n8n+tavily',
        results: [
          {
            title: 'Fuente de prueba',
            url: 'https://example.com/chile-hoy',
            content: 'Resumen actual de prueba.',
            source: 'example.com',
          },
        ],
        context: 'WEB_SEARCH_CONTEXT:\n1. title: Fuente de prueba\n   url: https://example.com/chile-hoy\n   content: Resumen actual de prueba.',
      };
    },
  },
  async webSearchResponder({ webSearchContext }) {
    assert.match(webSearchContext, /WEB_SEARCH_CONTEXT/);
    return 'Ya, mi rey. Revise informacion actual y encontre una fuente de prueba.';
  },
});

assert.equal(called, true);
assert.equal(success.ok, true);
assert.equal(success.route.kind, 'web_search');
assert.equal(success.diagnostics.web_search.ok, true);
assert.match(success.text, /mi rey|Revise informacion actual/i);

const fallback = await handleAesterChat('verifica si hay noticias recientes sobre trasplantes en Chile', {
  webSearchClient: {
    async searchWeb() {
      return { ok: false, status: 'offline', message: 'n8n offline' };
    },
  },
});

assert.equal(fallback.ok, true);
assert.equal(fallback.route.kind, 'web_search');
assert.equal(fallback.fallback_used, true);
assert.match(fallback.text, /conexion con n8n no respondio/i);

console.log('chat web search integration tests ok');
