import assert from 'node:assert/strict';
import { handleMemoryCommand } from '../memory/memory_commands.js';

const verifiedOptions = { userId: 'luciano-local', sessionId: 'memory-command-regression' };

const remember = await handleMemoryCommand('recuerda que trabajo mejor con pasos simples', verifiedOptions);
assert.equal(remember.handled, true);
assert.equal(remember.ok, true);
assert.match(remember.text, /guarde|guard[eé]/i);

const preference = await handleMemoryCommand('como prefiero que me expliques?', verifiedOptions);
assert.equal(preference.handled, true);
assert.match(preference.text, /Luciano|pasos simples|paso a paso|paciencia|claridad/i);

const forget = await handleMemoryCommand('olvida que trabajo mejor con pasos simples', verifiedOptions);
assert.equal(forget.handled, true);
assert.equal(forget.ok, true);

const show = await handleMemoryCommand('muestrame que recuerdas de mi', verifiedOptions);
assert.equal(show.handled, true);
assert.match(show.text, /Luciano|Lucho|rey|querido|compa|Universidad Autonoma|programacion/i);
assert.doesNotMatch(show.text, /token|password|De ti tengo confirmado|Recuerdos relevantes/i);

const unknown = await handleMemoryCommand('Cual es mi direccion?', verifiedOptions);
assert.equal(unknown.handled, true);
assert.match(unknown.text, /no tengo|no lo tengo|prefiero no invent|honesto/i);

console.log('memory commands tests ok');
