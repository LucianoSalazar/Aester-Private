import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildIdentityPrompt,
  getActiveVerifiedIdentity,
  resolveChannelIdentity,
  resolveVerifiedIdentity,
} from '../identity/identity_resolver.js';
import { handleMemoryCommand } from '../memory/memory_commands.js';
import { sanitizeAesterResponse } from '../persona.js';
import { buildUserProfileBlock } from '../personality/personality_layer.js';

const VERIFIED_USER_ID = 'luciano-local';

test('the canonical registry resolves only the exact verified user_id', () => {
  const active = getActiveVerifiedIdentity();
  assert.equal(active.verified, true);
  assert.equal(active.user_id, VERIFIED_USER_ID);
  assert.equal(active.display_name, 'Luciano');
  assert.equal(active.nickname, 'Lucho');

  for (const invalid of ['', 'local-user', 'luciano', 'intruso-local']) {
    const identity = resolveVerifiedIdentity(invalid);
    assert.equal(identity.verified, false);
    assert.equal(identity.display_name, '');
    assert.equal(identity.nickname, '');
  }
});

test('an allowlisted Telegram identity maps to the canonical user without embedding the external id', () => {
  const mapped = resolveChannelIdentity('telegram', '1001', { AESTER_TELEGRAM_ALLOWED_USER_IDS: '1001,1002' });
  assert.equal(mapped.verified, true);
  assert.equal(mapped.user_id, VERIFIED_USER_ID);
  assert.equal(resolveChannelIdentity('telegram', '9999', { AESTER_TELEGRAM_ALLOWED_USER_IDS: '1001,1002' }).verified, false);
});

test('unverified prompts and responses cannot reuse registered names or the contaminated vocative', () => {
  const prompt = buildIdentityPrompt('intruso-local');
  assert.doesNotMatch(prompt, /Luciano|Lucho/);

  const clean = sanitizeAesterResponse('Hola Luciano. Maximo, vamos.', { userId: 'intruso-local' });
  assert.doesNotMatch(clean, /Luciano|Lucho|Maximo|Máximo/);
  assert.match(clean, /vamos/i);
});

test('profile context is gated by both verified identity and matching profile user_id', () => {
  const profile = {
    user_id: VERIFIED_USER_ID,
    known_context: ['Prefiere explicaciones paso a paso.'],
  };
  assert.match(buildUserProfileBlock(profile, VERIFIED_USER_ID), /Luciano/);
  assert.doesNotMatch(buildUserProfileBlock(profile, 'intruso-local'), /Luciano|Lucho/);
  assert.doesNotMatch(buildUserProfileBlock({ ...profile, user_id: 'otro-user' }, VERIFIED_USER_ID), /Luciano|Lucho/);
});

test('identity questions stay neutral without a verified user_id and use the canonical name when verified', async () => {
  const unverified = await handleMemoryCommand('Sabes quien soy', { userId: 'intruso-local' });
  assert.equal(unverified.handled, true);
  assert.doesNotMatch(unverified.text, /Luciano|Lucho/);

  const verified = await handleMemoryCommand('Sabes quien soy', { userId: VERIFIED_USER_ID });
  assert.equal(verified.handled, true);
  assert.match(verified.text, /Luciano|Lucho/);
});
