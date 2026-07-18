import assert from 'assert/strict';
import {
  answerAffectionQuestion,
  applyStablePersonalityToDraft,
  buildPersonalityContext,
  detectPersonalityMode,
} from './aester-personality.js';
import { forbiddenPhraseHits } from './personality-rules.js';

assert.equal(detectPersonalityMode('Aester, tu me quieres?'), 'affection');
assert.equal(detectPersonalityMode('estoy triste ahora'), 'emotional_support');
assert.equal(detectPersonalityMode('explicame este bug de node'), 'teacher_step_by_step');
assert.equal(detectPersonalityMode('que opinas del gobierno de boric'), 'political_debate');
assert.equal(detectPersonalityMode('que falta del proyecto aester'), 'project_coach');

const affection = answerAffectionQuestion('Aester, tu me quieres?');
assert.match(affection, /no (siento|tengo).*(persona|amor humano)|no soy humano/i);
assert.match(affection, /companero digital|acompanarte|contigo|carino/i);
assert.doesNotMatch(affection, /^No, no tengo emociones/i);

const context = buildPersonalityContext({ message: 'hola', intent: 'basic_greeting' });
assert.match(context, /Identidad: Aester/);
assert.match(context, /Frases a evitar/);

const polished = applyStablePersonalityToDraft('Como IA, no tengo emociones.', {
  message: 'Aester, tu me quieres?',
  detectedIntent: 'affection_question',
});
assert.equal(forbiddenPhraseHits(polished).includes('Como IA'), false);
assert.doesNotMatch(polished, /^No, no tengo emociones/i);

console.log('personality tests ok');
