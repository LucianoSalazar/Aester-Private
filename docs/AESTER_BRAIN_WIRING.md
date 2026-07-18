# Aester Brain Wiring

Fecha: 2026-07-03

## Conexion

Entrega 2.5 conecta la capa cognitiva al flujo principal en `server/aester/core.js`.

La integracion se hace con:

- `prepareAesterBrainContext()` desde `server/aester/cognition/cognitive-adapter.js`
- `memory-base` para memoria selectiva
- `personality` para tono y limites emocionales
- safety rules cognitivas antes de herramientas sensibles

No se modifico `server/routes/chat.js` ni `server/aester/brain/router.js`.

## Punto De Integracion

`handleAesterChat()` prepara contexto cognitivo despues de las defensas base de seguridad y antes de ejecutar herramientas. Si la capa cognitiva propone una respuesta directa por safety, afecto o estado de proyectos/herramientas, responde localmente sin llamar herramientas reales.

Para respuestas con modelo, el bloque `AESTER COGNITIVE CONTEXT` se suma al contexto de prompt existente. Si la cognicion falla, el error queda en log y el flujo clasico sigue.

## Feature Flag

La integracion queda protegida por:

```powershell
AESTER_COGNITION_ENABLED=true
```

Valor por defecto: activo. Para rollback rapido:

```powershell
$env:AESTER_COGNITION_ENABLED='false'
```

Valores que desactivan: `false`, `0`, `off`, `no`, `disabled`.

## Uso De Memory-Base

La capa no carga toda la memoria. Recupera segun intencion:

- saludo: contexto liviano;
- proyecto Aester: memoria/proyecto relevante;
- "que falta": project state + tool state;
- Gmail: safety Gmail + tool state;
- Drive: safety Drive + tool state, knowledge solo si corresponde;
- Finance: tool state, sin duplicar gastos.

## Uso De Personality

El personality module aporta:

- identidad estable;
- tono cercano y calido;
- limites emocionales sanos;
- respuesta afectiva sin fingir humanidad;
- estilo profesor paso a paso.

Instrucciones exactas como "responde solo con listo" siguen pasando por el retorno estricto anterior y no se sobrepersonalizan.

## Safety

La capa cognitiva puede bloquear o pedir datos antes de herramientas:

- Gmail no envia sin confirmacion explicita.
- Calendar pide fecha/hora y confirmacion cuando corresponde.
- Drive no borra, mueve, comparte ni cambia permisos sin confirmacion.
- Secretos/tokens se bloquean por las defensas existentes y no se guardan.

## Archivos Tocados

- `server/aester/core.js`
- `server/aester/cognition/cognitive-adapter.js`
- `server/aester/cognition/run-cognition-tests.js`
- `docs/AESTER_BRAIN_WIRING.md`
- `docs/AESTER_COGNITIVE_LOOP.md`
- `docs/file-backups/brain-wiring-preflight-20260703-211516.txt`

## Rollback

Primera opcion:

```powershell
$env:AESTER_COGNITION_ENABLED='false'
```

Segunda opcion, si se requiere restaurar archivos sensibles:

- Backup: `D:\Aester\backup_brain_wiring_20260703-211516`
- Backups individuales: `D:\Aester\backup_brain_wiring_20260703-211516\individual-sensitive-backups`

Restaurar solo el archivo necesario y no tocar cambios ajenos.

## Pruebas

Pruebas esperadas:

- `node --check server\aester\core.js`
- `node --check server\aester\cognition\cognitive-adapter.js`
- `node server\aester\personality\run-personality-tests.js`
- `node server\aester\cognition\run-cognition-tests.js`
- `/api/status`
- `/api/memory/status`
- `POST /api/chat`

## Pendiente

- Probar Telegram manualmente si el frente n8n/Telegram esta disponible.
- Ajustar profundidad de contexto tras observar uso real.
- Mantener feature flag disponible hasta estabilizar respuestas en varias sesiones.

## Riesgos Conocidos

- El repo tenia cambios preexistentes en rutas principales y frentes paralelos.
- La integracion fue acotada a `core.js` para evitar reescritura de rutas.
- Si una respuesta se vuelve demasiado larga, desactivar flag y ajustar compactacion de `buildCognitivePromptBlock`.
