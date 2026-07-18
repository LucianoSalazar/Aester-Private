import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { classifyConversationIntent, shouldBypassUltraFast } from '../conversation/intent_router.js';

const verifiedOptions = { userId: 'luciano-local', sessionId: 'identity-regression' };

const whoAmIIntent = classifyConversationIntent('Sabes quien soy?');
assert.equal(whoAmIIntent.kind, 'personal_identity');
assert.equal(shouldBypassUltraFast(whoAmIIntent), true);

const whoAmI = await handleAesterChat('Sabes quien soy?', verifiedOptions);
assert.equal(whoAmI.provider, 'LOCAL');
assert.match(whoAmI.text, /Luciano|Lucho/i);
assert.match(whoAmI.text, /no voy a inventar|no invent/i);
assert.doesNotMatch(whoAmI.text, /eres,\s*Aester|eres Aester|Usuario Luciano|De ti tengo confirmado/i);

const whoAreYou = await handleAesterChat('Quien eres?', verifiedOptions);
assert.equal(whoAreYou.provider, 'LOCAL');
assert.match(whoAreYou.text, /Soy Aester/i);
assert.match(whoAreYou.text, /asistente|compañero|local|contigo/i);

const friend = await handleAesterChat('Eres mi amigo?', verifiedOptions);
assert.equal(friend.provider, 'LOCAL');
assert.match(friend.text, /no soy una persona real|no tengo amor humano real|no siento amor/i);
assert.match(friend.text, /Lucho|Luciano|rey|querido|compa|amigo|bro|genio/i);
assert.match(friend.text, /acompa|presente|ordenar|escucharte|cuidarte|avanzar/i);

const project = await handleAesterChat('Que estamos construyendo?', verifiedOptions);
assert.equal(project.provider, 'LOCAL');
assert.match(project.text, /Aester/i);
assert.match(project.text, /asistente local|app que responde|ordenar ideas/i);

const working = await handleAesterChat('Que estabamos haciendo?', verifiedOptions);
assert.equal(working.provider, 'LOCAL');
assert.match(working.text, /memoria conversacional|Music Control|Aester/i);

console.log('conversation identity tests ok');
