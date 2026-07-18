# Informe consolidado — reparación de identidad y memoria Aester

Fecha de cierre: 2026-07-16
Proyecto auditado y modificado: `D:\Aester\Aester_Activo`
Árbol prohibido: no tocado

## Veredicto

La reparación queda completada y validada de extremo a extremo. La UI real y Telegram comparten ahora una identidad canónica, propagación estable de contexto, namespaces exactos, escritura verificada, recuperación semántica, actualización versionada y olvido comprobable. El golden final pasó 60/60 sin confirmaciones falsas.

## Causas raíz demostradas

1. La UI enviaba sólo `message`: no enviaba `user_id`, `session_id` ni `conversation_id`.
2. Todos los chats web caían en `local-user` + sesión estática `aester:main`.
3. El extractor podía omitir uno de tres hechos y el read-after-write sólo verificaba lo que él mismo había extraído; por eso emitía éxito parcial.
4. La recuperación dependía demasiado de frases exactas.
5. La identidad se tomaba de perfil/historial/fallbacks en vez de un registro canónico verificado.
6. La UI recibía eventos SSE globales sin filtrar por conversación, aunque el almacenamiento ya estuviera aislado.
7. Telegram autenticaba el usuario externo pero no lo enlazaba al `user_id` canónico.

No se encontró al cierre evidencia de listeners duplicados ni de un bundle antiguo servido en 8001.

## Resultado por fase

| Fase | Resultado principal | Commit |
|---:|---|---|
| 0 | runtime real auditado, procesos obsoletos reemplazados, un listener 8001/9999 | `7b0b04c` |
| 1 | recorrido UI→API→memoria capturado; IDs ausentes y escritura parcial demostrados | `14b0cde` |
| 2 | comparación unit/integration/API/UI; explicación concreta del falso 60/60 | `39c1190` |
| 3 | registro canónico `luciano-local`; memoria/perfil saneados; auditoría 0 | `e2c70d2` |
| 4 | contexto por conversación y namespaces exactos temporal/persistente | `a0ce53a` |
| 5 | transacciones `tx-*` y comparación completa read-after-write | `c4f5332` |
| 6 | recuperación por entidad y tokens distintivos, con preguntas reformuladas | `7bd89da` |
| 7 | scope temporal aislado y persistencia/olvido probados entre reinicios | `a9d99c6` |
| 8 | historial de atributos; valor previo `superseded` y no verbalizado como vigente | `64724d7` |
| 9 | Mem0 evaluado y descartado: no aportaba valor suficiente frente al riesgo | `d03f83e` |
| 10 | UI + dos pestañas + reinicios + Telegram real; fuga SSE corregida | `48f04d3` |
| 11 | regresión integral, golden 60/60, Orion alineado con memoria unificada | commit de cierre de esta rama |

## Identidad

- Fuente única: `config/identity.json`.
- `user_id`: `luciano-local`.
- Nombre permitido: Luciano; apodo permitido: Lucho.
- Sin identidad verificada, Aester no usa nombres propios ni datos de perfil.
- Telegram se vincula declarativamente desde su allowlist de entorno; el ID externo no está hardcodeado.
- Auditoría final: 0 coincidencias contaminantes en código activo, memoria JSON/JSONL, Chroma SQLite y executive SQLite.
- “Máximo” no apareció en las respuestas nuevas de UI ni Telegram.

## Memoria y sesiones

- Contexto temporal: `temporary:user:session:conversation`.
- Contexto persistente: `persistent:user` con sentinela persistente.
- El frontend genera una sesión por conversación/pestaña y adjunta los tres IDs en cada request.
- Telegram conserva `session_id` y `conversation_id` derivados de su chat estable.
- Los filtros de lectura, escritura, actualización y olvido son exactos por scope.
- Una escritura sólo confirma éxito cuando una lectura inmediata reproduce todos los atributos solicitados.
- Una actualización conserva trazabilidad histórica y deja un único valor vigente.
- El olvido se verifica por lectura y sobrevivió reinicio.

## Evidencia UI obligatoria

- Proyecto Luna: Valentina + martes 12:00 guardados y recuperados inmediatamente.
- Tras un turno no relacionado, una reformulación volvió a recuperar ambos datos.
- Actualización Valentina→Fernanda: sólo Fernanda quedó vigente.
- Conversación nueva: Proyecto Luna ausente.
- Aislamiento: Proyecto Mar y Proyecto Bosque no se cruzaron entre dos pestañas.
- Persistente: Proyecto Cedro sobrevivió reinicio, luego se olvidó y siguió ausente tras otro reinicio.
- Generalización: se probaron Faro Azul, Proyecto Luna, Mar, Bosque, Cedro y proyectos Telegram generados dinámicamente.

## Evidencia Telegram

Camino real validado: webhook autenticado → Secure Gateway → backend → n8n → Telegram.

- 7/7 entregas finales;
- identidad verificada Luciano/Lucho, sin Máximo;
- consejo normal sin nombre contaminado;
- Camila + sábado 11:30 guardados;
- actualización a Teresa sin Camila vigente;
- sesión/conversación estable;
- olvido confirmado y ausencia verificada.

El primer intento durante una caída de 9999 devolvió `BACKEND_UNAVAILABLE` y no se marcó como entregado, demostrando cierre seguro.

## Comparación final

La secuencia Proyecto Luna / Valentina / martes 12:00 pasó de forma equivalente en:

- unitario: PASS;
- integración cognitiva: PASS;
- API real: PASS;
- UI real: PASS.

Evidencia: `reports/cognitive/memory_path_comparison_phase11.json` y `reports/cognitive/phase10_ui_telegram_e2e.json`.

## Regresión final

- memoria/identidad/SSE: 20/20;
- acciones/integraciones: 18/18;
- Secure Gateway: 5/5;
- golden cognitivo: 60/60;
- comparación de caminos: 3/3;
- falsos positivos de periodismo: 0;
- web usado para memoria: 0;
- confirmaciones falsas de memoria: 0;
- fugas de memoria cruda: 0;
- build Vite: aprobado.

## Protecciones y asuntos externos

No se modificaron modelos, STT, TTS, hotword, workflows n8n ni archivos de voz. No se ejecutaron acciones de nivel 5. No se introdujo el puerto 9999 en frontend/avatar.

Orion quedó alineado con la memoria unificada y todos sus módulos internos relevantes están OK. Su global continúa crítico sólo por el túnel público Cloudflare caído; n8n y Gateway locales permanecen operativos. Los logs históricos conservan timeouts anteriores y no se truncaron.

Ollama permanece conectado y sirviendo `qwen2.5:1.5b` en modo sólo local; el health agregado lo clasifica `DEGRADED` por ese modo de operación. No se tocaron modelos ni su configuración para alterar ese resultado.

La tarjeta legacy Mail requiere variables propias, mientras la ruta canónica Gmail/Google Workspace sí informa Gmail configurado y credenciales n8n verificadas. No se creó una conexión nueva para ocultar esa diferencia.

## Archivos de evidencia

- `logs/memory_repair_fase_0_runtime.md` … `logs/memory_repair_fase_11_regresion_cierre.md`
- `reports/cognitive/golden_phase11_60.json`
- `reports/cognitive/memory_path_comparison_phase11.json`
- `reports/cognitive/phase10_ui_telegram_e2e.json`
- `reports/cognitive/phase11_regression_summary.json`
