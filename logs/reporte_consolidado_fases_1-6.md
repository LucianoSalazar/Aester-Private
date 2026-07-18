# Reporte consolidado — Fases 1 a 6

Fecha: 2026-07-15
Proyecto activo: `D:\Aester\Aester_Activo`

## Resultado general

Aester pasó de una base con memoria duplicada y capacidades dispersas a una arquitectura local integrada: memoria única con Chroma/SQLite y vigencia, router/planificador con permisos, cuatro cerebros Ollama ajustados a CPU, voz local continua con activación verificada y conectores periodísticos registrados. Las seis fases se ejecutaron con backup previo y reporte propio.

El núcleo funcional queda estable. Dos áreas son parciales y están medidas: latencia de voz por encima del ideal y despliegue cloud de Fase 6 pendiente de credenciales/configuración/elección del usuario.

## Cambios de punta a punta

1. Memoria: se migraron 28 registros legados, se dejó `data/aester/memory/` como única fuente runtime y se archivó `memory-base` sin pérdida.
2. Memoria avanzada: 32 episodios en Chroma, 88 registros con vigencia, SQLite ejecutiva y auditor semántico.
3. Cerebro ejecutivo: 4 intenciones, planes Pydantic, autonomía 0–5, máximo 8 pasos/un reintento y bloqueo absoluto de nivel 5 sin presencia.
4. Modelos: cuatro Modelfiles reproducibles, bases más livianas ya instaladas y mejoras frías de 20,9–83,6 % según tarea.
5. Voz: OpenWakeWord + frase verificada, Silero VAD, faster-whisper base, Kokoro em_alex y fallbacks Edge/pyttsx3.
6. Conectores: Google Tasks con espejo local, RSS, transcripción, estado Notion/Obsidian y detección de páginas; seis herramientas nuevas y tres workflows n8n inactivos/importables.

## Criterios de aceptación

| Fase | Criterio | Estado | Evidencia resumida |
|---:|---|---|---|
| 1 | Un solo sistema de memoria activo y datos preservados | Cumplido | 28 migrados; memory-base archivado; cognición OK. |
| 1 | Pomodoro funcional | Cumplido | QTimer conectado; 2/2 tests. |
| 1 | Smoke tests | Cumplido | backend, frontend, cerebro y memoria OK. |
| 1 | Frontend 8001 intacto | Cumplido | HTTP 200 final. |
| 2 | Chroma local y consulta semántica | Cumplido | 32 episodios; similitud validada. |
| 2 | Vigencia en nuevos datos semánticos | Cumplido | 88/88 migrados; escritura con defaults. |
| 2 | Memoria ejecutiva de tarea | Cumplido | `working_memory`, `task_state`, `task_steps`; E2E OK. |
| 2 | Detector de contradicciones | Cumplido | 0 reales; fixture detectó 1 sin resolverla. |
| 3 | Router ≥10 ejemplos, cuatro tipos | Cumplido | 12/12; 0,844 ms máximo en regresión final. |
| 3 | Tarea multi-paso real registrada | Cumplido | 2 pasos, estado `completed`. |
| 3 | Acción nivel 5 pide confirmación | Cumplido | handler destructivo ejecutado 0 veces. |
| 3 | Máximo 8 pasos y un reintento | Cumplido | 9 pasos rechazados; 2 intentos totales. |
| 4 | `think:false` resuelto donde aplica | Cumplido/N/A | 0 modelos Qwen3 afectados; test impide regresión futura. |
| 4 | Línea base por tipo de tarea | Cumplido | charla, consulta y plan antes/después. |
| 4 | Sin modelos nuevos no aprobados | Cumplido | 18 antes y después; 0 descargas. |
| 5 | Wake word sin falsos positivos excesivos 10 min | Cumplido | 0 en 600,656 s. |
| 5 | VAD en al menos 10 pruebas | Cumplido | 10/10 inicio y fin. |
| 5 | Latencia documentada/ideal 3–4 s | Parcial | 8,59–9,42 s caliente; límite CPU/RAM. |
| 5 | Interrupción de voz | Cumplido | barge-in llamó `tts.stop()` una vez. |
| 5 | Edge TTS y pyttsx3 intactos | Cumplido | ambos disponibles; fallback Edge simulado OK. |
| 6 | E2E por conector | Parcial | E2E local/aislado OK; cloud/notificaciones reales pendientes. |
| 6 | Registro y riesgo de todos los conectores | Cumplido | 6/6; registro total 36. |
| 6 | Sin API paga no consultada | Cumplido | 0 APIs pagas. |

## Backups y commits

| Fase | Backup previo | Commit |
|---:|---|---|
| 1 | `pre-fase-1-2026-07-15_173727` | `68c61bc` |
| 2 | `pre-fase-2-2026-07-15_180154` | `240ce05` |
| 3 | `pre-fase-3-2026-07-15_181728` | `78ba152` |
| 4 | `pre-fase-4-2026-07-15_182821` | `da2bf86` |
| 5 | `pre-fase-5-2026-07-15_184449` | `6f726ee` |
| 6 | `pre-fase-6-2026-07-15_192500` | registrado en rama `fase-6-conectores-n8n` |

## Pendientes y decisiones de Lucho

- Autorizar una credencial Google Tasks OAuth con scope `tasks` y decidir la lista objetivo; hasta entonces se usa espejo local.
- Definir URLs RSS, palabras clave, URLs de páginas y chat Telegram antes de activar los dos monitores.
- Elegir explícitamente Notion u Obsidian para fichas periodísticas; no se escribió en ninguno.
- Importar/activar los tres workflows Fase 6 sólo cuando termine el trabajo n8n concurrente y después hacer una prueba real de notificación.
- Optimizar voz: la ruta caliente tarda 8,59–9,42 s y Presence + Kokoro ronda 2,18 GB RSS.
- Google Drive directo y ElevenLabs siguen sin credenciales; no son necesarios para la ruta local actual.
- Evaluar un encoder semántico local mejor si se necesita más precisión; el embedding actual prioriza privacidad y cero descargas.
- El árbol general conserva numerosos cambios ajenos/preexistentes no adoptados por estos commits.

## Integridad final

- Frontend: `http://127.0.0.1:8001/` respondió HTTP 200. Ninguna fase introdujo una referencia frontend/avatar al puerto 9999.
- Backend: saludable en su puerto 9999; ese puerto no se trasladó al frontend/avatar.
- `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`: no fue modificado. Su `LastWriteTime` de raíz sigue en 2026-07-03 14:35:59.
- n8n real: HTTP 200 y exactamente los tres workflows activos originales después de la validación aislada.
- Presence: PID 17948, voz ready, Kokoro activo y frase `Aester, te necesito`.

## Próximos pasos sugeridos

1. Fase 7 — Proactividad controlada: briefings y recordatorios opt-in, límites horarios, trazabilidad y botón de pausa.
2. Fase 8 — Multimodalidad local: extracción de imágenes/documentos y evidencia visual sin incorporar un modelo pesado por defecto.
3. Fase 9 — Multidispositivo: sincronización cifrada de tareas/memoria con identidad por dispositivo y revocación simple.
4. Antes de esas fases: cerrar OAuth/configuración de Fase 6 y reducir latencia/huella de voz con benchmarks sin contención.
