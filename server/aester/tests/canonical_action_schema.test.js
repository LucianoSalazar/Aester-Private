import assert from 'node:assert/strict';
import { canonicalActionSchema } from '../../secure-gateway/schemas.js';

for (const action of ['gmail_draft', 'weather_request', 'spotify.open', 'spotify.search', 'youtube.open_result']) {
  const parsed = canonicalActionSchema.safeParse({ request_id: `schema-${action}`, action, parameters: {} });
  assert.equal(parsed.success, true, action);
}

for (const action of ['Spotify.open', 'youtube/open', 'youtube open', '.youtube', 'youtube..search']) {
  const parsed = canonicalActionSchema.safeParse({ request_id: 'schema-invalid', action, parameters: {} });
  assert.equal(parsed.success, false, action);
}

console.log('canonical action schema tests ok');
