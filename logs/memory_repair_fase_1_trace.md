# Reparación de memoria — Fase 1: recorrido UI → backend → memoria

Fecha: 2026-07-16 (America/Santiago)

## Protección

- Backup previo: `D:\Aester\Backups\memory-repair-fase-1-2026-07-16_161941` (391 archivos, 168.866.428 bytes y bundle Git).
- Rama: `memoria-repair-fase-1-trace`.
- El frente de Presence quedó fuera de alcance.

## Interacción real capturada

La prueba se ejecutó escribiendo y enviando desde el textbox visible `Mensaje para Aester` en `http://127.0.0.1:8001/`.

Mensaje de escritura:

`Recuerda durante esta conversación que mi proyecto Faro Azul tiene como fuente principal Camila y vence el jueves a las 09:00.`

Respuesta visible:

`Listo, guardé Faro Azul durante esta conversación.`

Lectura desde el mismo chat:

`¿Cuál es la fuente principal y cuándo vence Faro Azul?`

Respuesta visible y JSON:

`No me has indicado todavía cuál es la fuente principal de Faro Azul.`

## Request y response exactos

- Endpoint: `POST /api/chat` a través del proxy Vite 8001 → backend 9999.
- Payload emitido por el frontend: `{"message":"¿Cuál es la fuente principal y cuándo vence Faro Azul?"}`.
- `runId`: `aester-1784233765953-wrhgwn`.
- Route: `memory_read`, confidence `0.99`.
- Modelo: `aester-structured-memory`; provider `LOCAL`; `fallback_used=false`.
- El response expone los aliases `text`, `texto`, `response`, `reply`, `answer`, `message` y `spokenResponse`, todos con el mismo contenido.

La instrumentación de consola utilizada para capturar el JSON se retiró después de la prueba. `src/components/chat.js` quedó byte a byte igual que antes.

## Identificadores resueltos

| Campo | Valor real | Origen |
|---|---|---|
| `session_id` | `aester:main` | `config.agent.sessionKey`, porque la UI no envía sesión |
| `user_id` | `local-user` | fallback de `server/routes/chat.js`, porque la UI no envía usuario |
| `conversation_id` | ausente | no se genera ni se propaga |
| `turn_id` escritura | `turn-1784233489707-k6vbki` | generado por el backend |
| `turn_id` lectura | `turn-1784233765953-p4ppfe` | generado de nuevo por el backend |
| `source/channel` | `web` | fallback del route |

La UI envía únicamente `message`; no conserva identidad, sesión, conversación ni turno. Escritura y lectura sí llegaron al mismo PID de backend y al mismo proceso en esta captura.

## Namespace y contenido efectivamente escrito

Se agregó el endpoint diagnóstico de solo lectura `GET /api/memory/session`, que devuelve memoria temporal redactada del proceso activo.

- Store: `in_process_session_entities`.
- Namespace: `temporary:aester:main`.
- Clave efectiva: `aester:main::faro-azul`.
- Scope: `conversation`.
- Hechos escritos: `name=Faro Azul`, `deadline=jueves a las 09:00`.
- Hecho solicitado pero perdido: `primary_source=Camila`.
- `facts.jsonl` no cambió, confirmando que esta escritura fue temporal y no persistente.

## Diagnóstico confirmado

El sistema posee read-after-write, pero verifica únicamente los atributos que el extractor alcanzó a producir. No compara la intención completa del usuario contra el registro final. Por eso confirmó de forma optimista que había guardado el proyecto aun cuando perdió uno de los tres hechos solicitados.

También quedó confirmado que:

- el aislamiento temporal usa solo `session_id`, no `user_id + session_id`;
- todos los chats web comparten la sesión estática `aester:main`;
- no existe `conversation_id`;
- una pregunta reformulada (`¿Qué recuerdas del proyecto Faro Azul y cuál es su fuente?`) no fue clasificada como lectura de memoria y cayó al LLM, que respondió usando el nombre hardcodeado `Luciano`.

Estos defectos explican tanto la memoria UI rota como la contaminación de identidad y definen el trabajo de las siguientes fases.
