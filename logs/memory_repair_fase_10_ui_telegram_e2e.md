# Fase 10 — UI y Telegram E2E reales

Fecha: 2026-07-16
Rama: `memoria-repair-fase-10-ui-telegram-e2e`
Backup previo: `D:\Aester\Backups\memory-repair-fase-10-2026-07-16_181416` (795 archivos, 241.744.377 bytes)

## Resultado

Fase 10 aprobada. Las pruebas se ejecutaron en la interfaz real servida en `127.0.0.1:8001`, contra el backend real en `127.0.0.1:9999`, y por el webhook autenticado de Telegram en el Secure Gateway. No se usaron respuestas especiales para los nombres o proyectos de prueba.

## Identidad en UI

- Un consejo normal no produjo `Máximo`, nombres ajenos ni repetición innecesaria de Luciano.
- La identidad canónica siguió siendo `luciano-local`, con nombre público Luciano y apodo Lucho.
- Una consulta libre tardó demasiado y Presence reinició el backend. Esto se registró como timeout operativo, no como éxito cognitivo.

## Memoria temporal en UI

Secuencia obligatoria en una conversación limpia:

1. Se guardó Proyecto Luna con fuente Valentina y vencimiento martes 12:00.
2. La lectura inmediata recuperó los tres hechos.
3. Tras un turno intermedio (`2+2`), una pregunta reformulada volvió a recuperar fuente y fecha.
4. Se actualizó la fuente a Fernanda.
5. La lectura posterior devolvió Fernanda y no presentó Valentina como vigente.
6. Una conversación nueva no recuperó Proyecto Luna.

## Aislamiento real entre pestañas

La primera ejecución descubrió un defecto que no estaba en el almacenamiento: los eventos SSE de chat se difundían globalmente y una pestaña podía renderizar la respuesta de otra. El backend sí había aislado los namespaces, pero la presentación cruzaba respuestas.

Corrección aplicada:

- cada evento SSE de chat contiene `user_id`, `session_id` y `conversation_id`;
- los tokens y la respuesta final llevan el mismo contexto exacto;
- la UI descarta eventos sin contexto de conversación o con cualquier campo distinto;
- los eventos globales de sistema conservan su comportamiento.

Repetición real post-corrección:

- sesión A guardó Proyecto Mar / Marina / miércoles 14:00;
- sesión B guardó Proyecto Bosque / Benjamín / jueves 09:30;
- A no recuperó Bosque y B no recuperó Mar;
- ninguna pregunta, confirmación ni respuesta negativa apareció en la pestaña ajena.

## Memoria persistente en UI

- Se guardó Proyecto Cedro / Daniela / viernes 17:00 de forma persistente.
- Después de reiniciar el backend, la UI recuperó Daniela y viernes 17:00.
- La UI pidió olvidar Proyecto Cedro y recibió confirmación verificada.
- Después de un segundo reinicio, la consulta respondió que no había recuerdos guardados sobre Proyecto Cedro.

## Telegram real

Se ejercitó el camino: webhook Telegram autenticado → Secure Gateway → `/api/chat` → n8n → entrega Telegram.

La primera tentativa devolvió `BACKEND_UNAVAILABLE` porque Presence había perdido el listener 9999. El Gateway no marcó el mensaje como entregado. Después de levantar una única instancia limpia, la prueba reveló que el usuario externo permitido aún no estaba enlazado a la identidad canónica: Aester respondió de forma neutral, correctamente, en vez de inventar un nombre.

Se agregó un mapeo declarativo en `config/identity.json`: el canal Telegram resuelve sus IDs externos desde la allowlist indicada por entorno y los vincula al `user_id` canónico. El número externo no quedó hardcodeado en código ni configuración versionada. El Secure Gateway hace la traducción sólo después de validar secret y allowlists, y conserva `channel_user_id` separado para trazabilidad.

Repetición final:

- 7/7 mensajes aceptados y entregados;
- identidad: Luciano/Lucho verificados, sin Máximo;
- consejo normal: sin contaminación de identidad;
- memoria: Camila + sábado 11:30 recuperados;
- actualización: Teresa vigente, Camila retirada;
- `session_id` y `conversation_id` iguales al chat estable durante toda la prueba;
- olvido final verificado por lectura negativa.

El proyecto de Telegram fue generado dinámicamente (`Proyecto Telegram MRO39ZNA`) y se eliminó al terminar.

## Validaciones automatizadas

- sintaxis de rutas, SSE, resolver de identidad y probe Telegram;
- resolver canónico de identidad: 5/5;
- Secure Gateway fase 1 con mapeo Telegram: aprobado;
- prueba dedicada de propagación de contexto SSE;
- evidencia estructurada: `reports/cognitive/phase10_ui_telegram_e2e.json`.

## Seguridad y alcance

- Ningún token, secret, user ID o chat ID de Telegram se guardó en los reportes.
- No se modificó Presence, hotword, STT, modelos, n8n ni acciones protegidas.
- La única modificación del Secure Gateway fue necesaria para consistencia de identidad en el canal ya existente.
- No se introdujo ninguna referencia nueva al puerto 9999 en frontend/avatar.
