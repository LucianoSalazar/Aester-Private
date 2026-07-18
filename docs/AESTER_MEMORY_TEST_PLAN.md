# Aester Memory Test Plan

Fecha: 2026-06-25

## Estado

Plan de pruebas corregido contra el repo real. Esta fase no implementa memoria.

## Suite 0 obligatoria: regresion de estabilidad

Debe ejecutarse siempre antes y despues de implementar memoria en Fase B:

1. `npm run build`
2. `python .\desktop_app\main.py --check`
3. `POST /api/chat` con `hola`
4. `POST /api/llm-raw` con prompt `responde solo OK`
5. `GET /api/actions/status`
6. `GET /api/voice/status`
7. Verificar que Word sigue con comando real: `crea un Word que diga: Este documento fue creado por Aester`
8. Verificar Music Control como busqueda segura, no autoplay real: `auto_played=false`

## Suite 1: identidad basica

Casos esperados para Fase B:

- Usuario: "Sabes quien soy?"
- Esperado: Aester identifica a Luciano si `profile.name` lo contiene.
- Si el perfil no tiene nombre, debe decir que no tiene ese dato.

- Usuario: "Eres mi amigo?"
- Esperado: respuesta cercana y honesta, sin confundir usuario/asistente.

- Usuario: "Que estamos construyendo?"
- Esperado: mencionar Aester si `active_context` o `projects` lo contienen.

## Suite 2: datos personales

- Si edad no esta en `data/aester/memory/profile.json`, Aester debe decir que no tiene guardada la edad.
- Si fecha de nacimiento no esta en `profile.json`, no debe inventarla.
- No calcular edad sin fecha confiable guardada.

## Suite 3: contexto academico

Usar:

- UA / Universidad Autonoma de Chile

Usar siempre ese nombre para referirse a la universidad.

## Suite 4: modelo

No exigir un modelo concreto.

Usar:

- modelo actual reportado por `GET /api/model-status`
- o modelo actual disponible en Ollama

## Suite 5: voz

Voz nativa/Safe Final Mode debe seguir estable.

ElevenLabs:

- test opcional
- solo si esta activo/configurado
- no marcar falla si esta desactivado

## Suite 6: memoria explicita

Solo para Fase B, despues de implementacion:

- "Recuerda que prefiero respuestas breves"
- "Que recuerdas de mis preferencias?"
- "Olvida X" solo si existe comando seguro implementado

## Criterio de falla real

Falla si:

- Aester confunde Luciano con Aester.
- Aester inventa edad/fecha.
- `/api/chat` deja de responder.
- `/api/llm-raw` deja de responder.
- Safe Actions o voz se rompen.
- El router ejecuta acciones peligrosas desde lenguaje natural.

No falla si:

- Spotify/YouTube no hacen autoplay, porque esta fase solo garantiza busqueda segura.
- ElevenLabs esta desactivado.
- El modelo reportado no coincide con una expectativa fija antigua.
# Phase B-J Implementation Update

Fecha: 2026-06-25

Tests automatizados creados:

- `server/aester/tests/conversation_identity.test.js`
- `server/aester/tests/memory_engine.test.js`
- `server/aester/tests/memory_commands.test.js`
- `server/aester/tests/conversation_regression.test.js`

Comandos:

```powershell
node server\aester\tests\conversation_identity.test.js
node server\aester\tests\memory_engine.test.js
node server\aester\tests\memory_commands.test.js
node server\aester\tests\conversation_regression.test.js
node server\aester\tests\safe_actions.test.js
```

Suite 0 de regresion obligatoria:

- `npm run build`
- `python .\desktop_app\main.py --check`
- `/api/chat OK`
- `/api/llm-raw OK`
- `/api/actions/status OK`
- `/api/voice/status OK`
- `/api/memory/status OK`

Pruebas conversacionales obligatorias:

- `sabes quien soy`
- `quien eres`
- `eres mi amigo`
- `que estamos construyendo`
- `que estabamos haciendo`
- `recuerda que trabajo mejor con pasos simples`
- `como prefiero que me expliques`
- `olvida que trabajo mejor con pasos simples`
- `muestrame que recuerdas de mi`

Anti-invencion:

- Si edad, direccion, familia, salud, cancion favorita o ayer no estan confirmados, Aester debe decir que no tiene ese dato.
