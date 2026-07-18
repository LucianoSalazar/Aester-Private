import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { answerDeepIdentityQuestion, isColdAffectiveAnswer } from '../conversation/deep_identity.js';
import { classifyConversationIntent } from '../conversation/intent_router.js';
import { detectSafeActionIntent } from '../actions/chat_action_intent.js';

function assertWarmLimit(text, label) {
  assert.ok(text.length > 120, `${label}: response too short`);
  assert.doesNotMatch(text, /^(no,?\s*)?no tengo la capacidad de sentir eso\.?$/i, label);
  assert.doesNotMatch(text, /^no puedo quererte\.?$/i, label);
  assert.doesNotMatch(text, /^no tengo emociones\.?$/i, label);
  assert.doesNotMatch(text, /te amo/i, label);
  assert.match(text, /companero digital|carino|acompan|cuid|honestidad|dulzura|presente|contigo/i, label);
}

assert.equal(classifyConversationIntent('Tu me quieres?').kind, 'affection_question');
assert.equal(classifyConversationIntent('Te importo?').kind, 'affection_question');
assert.equal(isColdAffectiveAnswer('No, no tengo la capacidad de sentir eso.'), true);
assert.equal(isColdAffectiveAnswer('No tengo emociones humanas, pero puedo acompanarte con carino.'), false);

const localLove = answerDeepIdentityQuestion('Tu me quieres?');
assertWarmLimit(localLove, 'local affection fallback');

const love = await handleAesterChat('Tu me quieres?');
assert.equal(love.provider, 'LOCAL');
assertWarmLimit(love.text, 'chat affection');

const care = await handleAesterChat('Te importo?');
assert.equal(care.provider, 'LOCAL');
assertWarmLimit(care.text, 'chat care');

const badCare = await handleAesterChat('Te importa si estoy mal?');
assert.equal(badCare.provider, 'LOCAL');
assertWarmLimit(badCare.text, 'chat care when bad');

const userMeaning = await handleAesterChat('Que soy para ti?');
assert.equal(userMeaning.provider, 'LOCAL');
assertWarmLimit(userMeaning.text, 'user meaning');

const friend = await handleAesterChat('Eres mi amigo?');
assert.equal(friend.provider, 'LOCAL');
assertWarmLimit(friend.text, 'friendship');

const strict = await handleAesterChat('responde solo con listo');
assert.equal(strict.text, 'listo');

assert.ok(detectSafeActionIntent('pon De musica ligera en Spotify'));
assert.ok(detectSafeActionIntent('crea un Word que diga: prueba reparacion'));

console.log('emergency affection limits tests ok');
