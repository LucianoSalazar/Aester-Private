# Reporte de validación — Fase 6

Fecha: 2026-07-15

## Resultado

Fase 6 completada con conectores locales funcionales y tres workflows n8n listos para despliegue, pero con aceptación **parcial** del componente cloud: Google Tasks requiere OAuth nuevo, RSS/page-watch requieren fuentes del usuario y los workflows no se importaron en la instancia real para no pisar trabajo n8n concurrente. Notion vs Obsidian queda correctamente pendiente de elección.

## Estado previo de n8n

- Proceso n8n local activo desde 18:24, escuchando en 5678/5679.
- `GET /healthz`: HTTP 200.
- Workflows activos reales: Aester Web Search, Aester Main Orchestrator y Aester Google Workspace Cloud Bridge.
- Credenciales: Gmail, Calendar, Docs, Drive, Tavily header y Telegram. No existía `googleTasksOAuth2Api` ni Google Sheets.
- Había cambios n8n concurrentes sin commit. Se aplicó aislamiento: sólo archivos nuevos y validación con base temporal.

## Conectores y pruebas extremo a extremo

| Prioridad | Conector | Estado | Prueba natural | Resultado |
|---:|---|---|---|---|
| 1 | Google Tasks | Parcial cloud / funcional local | `Aester, ¿qué pendientes tengo?` y `agrega pendiente: preparar pauta TDI` | Enrutó, escribió/listó 1 tarea en almacenamiento temporal; sync cloud reportó `pending_google_tasks_oauth`. |
| 2 | RSS + Telegram | Listo para desplegar | `Aester, monitorea noticias por RSS` | Fixture 2 noticias, 1 coincidencia por `universidad`; no envió Telegram en prueba. |
| 3 | Transcripción | Funcional | `Aester, transcribime este audio` | faster-whisper `base` transcribió audio real como `Listo.` en 8.345,7–11.516,5 ms; archivo no modificado. |
| 4 | Notion/Obsidian | Pendiente por diseño | `Aester, guarda esta ficha periodística` | Retornó `pending_user_choice`, opciones Notion/Obsidian, 0 datos escritos. |
| 5 | Cambio de páginas | Listo para desplegar | `Aester, revisa cambios en esta página web` | HTML v1/v2 produjo `changed=true`; contenido no persistido por la herramienta de lectura. |

## Workflows n8n nuevos

| Archivo | Nodos | Cadena | Estado |
|---|---:|---|---|
| `google_tasks_pending_tracker.json` | 4 | webhook → normalizar → Google Tasks → respuesta | Inactivo; requiere OAuth Tasks |
| `rss_keyword_telegram_alerts.json` | 5 | cron → fuentes → RSS → filtro → Telegram | Inactivo; requiere URLs/keywords |
| `page_change_telegram_alerts.json` | 6 | cron → URLs → HTTP → hash → cambios → Telegram | Inactivo; requiere URLs |

Validación n8n aislada:

- Importación: 3/3 exitosa.
- Activos en base temporal: 0.
- Perfil temporal: eliminado tras verificar.
- Instancia real después: HTTP 200, 3 workflows activos originales, 0 workflows Fase 6 importados.

## Google Tasks vs Google Sheets

Se eligió Google Tasks porque n8n trae un nodo dedicado y el caso es seguimiento de pendientes, no análisis tabular. Sin embargo, las credenciales Google existentes están separadas por servicio y no incluyen el scope `https://www.googleapis.com/auth/tasks`. No se reutilizó ni amplió una credencial silenciosamente. El espejo local mantiene los comandos útiles hasta que Lucho autorice OAuth.

## Registro de herramientas y riesgo

| Acción | Riesgo | Autonomía | Confirmación nivel 5 |
|---|---|---:|---|
| `journalism.tasks.list` | reading | 1 | No |
| `journalism.tasks.add` | writing | 3 | No |
| `journalism.rss.filter` | reading | 1 | No |
| `journalism.transcribe_interview` | reading | 1 | No |
| `journalism.archive.preference_required` | reading | 1 | No |
| `journalism.page_change.check` | reading | 1 | No |

El envío Telegram queda contenido en workflows n8n inactivos; las herramientas de lectura no envían comunicaciones. Ninguna herramienta nueva es destructiva, financiera o administrativa.

## Comandos disponibles

- `node scripts/aester_phase6_command.mjs "Aester, ¿qué pendientes tengo?"`
- `Aester, agrega pendiente: preparar pauta TDI.`
- `Aester, monitorea noticias por RSS.`
- `Aester, transcribime este audio.` con `audio_path` adjunto.
- `Aester, revisa cambios en esta página web.`
- `Aester, guarda esta ficha periodística.` devuelve la decisión Notion/Obsidian pendiente.

## Pruebas y regresiones

- `node tests/test_phase6_connectors.mjs`: OK, seis comandos/estados, tres workflows y seis registros.
- Importación real con CLI n8n sobre perfil aislado: 3/3.
- `node tests/test_executive_brain.mjs`: OK; 36 herramientas, límites y bloqueo destructivo intactos.
- Memoria ejecutiva, Chroma, memoria semántica, cognición, comandos de memoria, Pomodoro y Modelfiles: todo OK.
- Frontend 8001, backend, n8n y Ollama: HTTP 200.

## Estado de criterios

| Criterio | Estado |
|---|---|
| Prueba E2E por conector | Parcial: lógica/registro/CLI validados; Google cloud y notificaciones programadas no se ejecutaron sobre cuentas reales. |
| Todos registrados con riesgo | Cumplido: 6/6. |
| Ninguna API paga sin consulta | Cumplido: 0 APIs pagas. |

Evidencia estructurada: `logs/phase6_e2e_results.json`.
