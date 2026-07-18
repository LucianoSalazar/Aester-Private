import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { detectSafeActionIntent } from '../actions/chat_action_intent.js';

const hello = await handleAesterChat('hola');
assert.equal(hello.provider, 'LOCAL');
assert.match(hello.text, /hola|rey|querido|compa|acá|aca/i);

const ready = await handleAesterChat('responde solo con listo');
assert.equal(ready.provider, 'LOCAL');
assert.equal(ready.text, 'listo');

const spotify = detectSafeActionIntent('pon De musica ligera en Spotify');
assert.equal(spotify.action, 'play_spotify_search_safe');
assert.equal(spotify.payload.query, 'De musica ligera');

const youtube = detectSafeActionIntent('abre YouTube y busca De musica ligera');
assert.equal(youtube.action, 'open_youtube_search');
assert.equal(youtube.payload.query, 'De musica ligera');

const word = detectSafeActionIntent('crea un Word que diga: prueba de memoria');
assert.equal(word.action, 'create_word_document');
assert.equal(word.payload.content, 'prueba de memoria');

const address = await handleAesterChat('Cual es mi direccion?');
assert.equal(address.provider, 'LOCAL');
assert.match(address.text, /no tengo|no lo tengo|prefiero no invent|honesto/i);

const yesterday = await handleAesterChat('Que te dije ayer?');
assert.equal(yesterday.provider, 'LOCAL');
assert.match(yesterday.text, /no tengo|no lo tengo|prefiero no invent|honesto/i);

console.log('conversation regression tests ok');
