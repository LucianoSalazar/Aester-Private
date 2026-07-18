import assert from 'node:assert/strict';
import http from 'node:http';
import {
  formatWebResultsForPrompt,
  normalizeWebSearchResults,
  searchWeb,
} from '../tools/n8n_web_search.js';

const nested = [{
  json: {
    results: [
      {
        title: 'Noticia Chile',
        url: 'https://example.com/chile',
        content: 'Resumen de prueba sobre Chile.',
        score: 0.91,
      },
      {
        title: 'Otra fuente',
        link: 'https://example.com/fuente',
        snippet: 'Segundo resultado.',
      },
    ],
  },
}];

const normalized = normalizeWebSearchResults(nested, 5);
assert.equal(normalized.length, 2);
assert.equal(normalized[0].title, 'Noticia Chile');
assert.equal(normalized[0].source, 'example.com');

const context = formatWebResultsForPrompt(normalized);
assert.match(context, /WEB_SEARCH_CONTEXT:/);
assert.match(context, /https:\/\/example\.com\/chile/);

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    assert.equal(req.method, 'PUT');
    const payload = JSON.parse(body);
    assert.equal(payload.source, 'aester');
    assert.equal(payload.user, 'local-user');
    assert.equal(payload.busqueda, 'busca noticias importantes de Chile hoy');

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      results: [
        {
          title: 'Fuente simulada',
          url: 'https://example.com/simulada',
          content: 'Contenido actual simulado sobre Chile.',
        },
      ],
    }));
  });
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const oldUrl = process.env.AESTER_N8N_WEB_SEARCH_URL;
const oldMethod = process.env.AESTER_N8N_WEB_SEARCH_METHOD;
process.env.AESTER_N8N_WEB_SEARCH_URL = `http://127.0.0.1:${port}/webhook/aester`;
process.env.AESTER_N8N_WEB_SEARCH_METHOD = 'PUT';

try {
  const result = await searchWeb('busca noticias importantes de Chile hoy', { maxResults: 5 });
  assert.equal(result.ok, true);
  assert.equal(result.provider, 'n8n+tavily');
  assert.equal(result.results.length, 1);
  assert.match(result.context, /Fuente simulada/);
} finally {
  if (oldUrl == null) delete process.env.AESTER_N8N_WEB_SEARCH_URL;
  else process.env.AESTER_N8N_WEB_SEARCH_URL = oldUrl;
  if (oldMethod == null) delete process.env.AESTER_N8N_WEB_SEARCH_METHOD;
  else process.env.AESTER_N8N_WEB_SEARCH_METHOD = oldMethod;
  await new Promise((resolve) => server.close(resolve));
}

console.log('n8n web search tests ok');
