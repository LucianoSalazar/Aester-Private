# Reparación de memoria — Fase 6: recuperación semántica

Fecha: 2026-07-16
Rama: `memoria-repair-fase-6-semantic-recovery`
Backup previo: `D:\Aester\Backups\memory-repair-fase-6-2026-07-16_180036`

## Resultado

La recuperación estructurada ya no exige repetir el nombre completo usado al guardar. Las entidades se ordenan por coincidencia del nombre exacto y por tokens distintivos; términos genéricos como “proyecto”, “informe” o “crónica” no bastan para seleccionar un recuerdo.

Solo se resuelve un candidato con score suficiente y margen inequívoco sobre el siguiente. Como las entidades candidatas provienen de `knownEntities()` ya filtrado por usuario, sesión, conversación y scope persistente, la aproximación semántica no abre cruces de namespace.

El router y el selector de atributos reconocen reformulaciones de lenguaje natural para:

- fuente: contacto, informante, entrevistado, «con quién debo hablar»;
- vencimiento: plazo, entrega, «para cuándo»;
- medio: plataforma, canal, «dónde sale».

Cuando la entidad existe pero falta el atributo pedido, Aester conserva lo conocido y responde explícitamente que ese dato no fue indicado.

## Evidencia

- `server/aester/tests/memory_semantic_recovery.test.js`: OK.
  - Guardado como `Crónica Estuario`.
  - Recuperación con «lo del estuario», «para cuándo» y «con quién debo hablar».
  - Atributo de plataforma ausente admitido sin negar la existencia del recuerdo.
  - `Informe Norte` y `Informe Sur` no se resuelven arbitrariamente con la consulta genérica «el informe».
- UI real:
  - Se guardó `Bitácora Neblina`, fuente Carmen, lunes 12:00.
  - Sin repetir el nombre completo, «¿Con quién debo hablar y para cuándo es lo de la neblina?» recuperó Carmen y lunes 12:00.
- Suite focalizada: semántica, read-after-write, aislamiento, cognición e identidad, todo OK.
- Suite dorada: `reports/cognitive/golden_phase6_semantic.json`, 20/20, sin falsos positivos de web o periodismo.

No se agregó dependencia vectorial ni conexión externa. No se modificaron Presence, voz, modelos, n8n ni puertos.
