# Registro de Cambios de n8n e Integraciones

Este documento registra todas las intervenciones realizadas en la arquitectura de n8n y los clientes relacionados en el backend para asegurar trazabilidad y facilidad de rollback.

## Formato
- **Fecha:**
- **Archivo:**
- **Cambio:**
- **Motivo:**
- **Prueba:**
- **Riesgo:**
- **Rollback:**

---

- **Fecha:** 2026-07-10 (Noche)
- **Archivo:** `integrations/n8n_action_orchestrator.json` (mediante `scripts/generate_n8n_orchestrator.js`)
- **Cambio:** Corrección de estructura de respuestas JSON y manejo de errores. Se añadieron nodos Switch para enrutamiento explícito a nodos `Respond to Webhook` independientes para códigos 200, 400 y 404, forzando la respuesta con body JSON y `Content-Type: application/json`.
- **Motivo:** El objeto devuelto por llamadas meteorológicas tenía JSON anidado como string, el tiempo de ejecución siempre era `0`, y los errores (como acción desconocida o parámetros inválidos) devolvían HTTP 200 y array vacío (`[]`).
- **Prueba:** Múltiples tests HTTP POST: se verificó extracción de tiempo de ejecución (2556ms y 10ms obtenidos), JSON del clima convertido correctamente a objeto profundo, error 404 y 400 retornados con body de respuesta estándar.
- **Riesgo:** Bajo. Mejora la estabilidad del cliente.
- **Rollback:** Importar un backup antiguo o modificar el script generador y volver a correr `npx n8n import:workflow`.

---

- **Fecha:** 2026-07-11
- **Archivo:** `scripts/generate_n8n_orchestrator.js` e infraestructura n8n
- **Cambio:** Se implementó una arquitectura de enrutamiento robusta para herramientas locales:
  1. Se redirigen todas las peticiones con "action" a `http://localhost:9999/api/actions`.
  2. Nodos Switch manejan explícitamente HTTP Statuses (200, 400, 404, 409).
  3. Se añadió un nodo de normalización de respuestas (`Normalize Local Action`) que formatea las salidas y captura errores de red (e.g. `ECONNREFUSED` si Aester está apagado).
  4. Se corrigió un bug crítico en la versión de n8n v2.21 donde el nodo "Webhook" fallaba en registrar la URL de producción en tiempo de ejecución de manera silenciosa si el nodo no contenía la propiedad raíz estática `webhookId`.
- **Motivo:** Garantizar que n8n nunca suprima ni oculte respuestas HTTP o status codes del backend, permitiendo a la UI/agente discernir entre un error de conexión, falta de confirmación de permisos (409), y peticiones erróneas (404/400).
- **Prueba:** Se corrieron requests automatizados vía `fetch` simulando acciones exitosas, acciones inexistentes (404) y acciones con confirmación pendiente (409), recibiendo payloads estructurados y los status codes exactos.
- **Riesgo:** Medio. Requiere que la base de datos de n8n esté sincronizada tras publicar.
- **Rollback:** Restaurar los archivos y restablecer base de datos o re-ejecutar el comando de `publish:workflow`.
