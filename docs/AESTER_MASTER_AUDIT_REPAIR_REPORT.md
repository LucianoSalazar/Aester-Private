# AESTER MASTER AUDIT REPAIR REPORT

Fecha: 2026-06-29

## 1. Resumen ejecutivo

Se hizo un checkpoint completo antes de modificar el proyecto y luego una auditoria quirurgica del flujo local de chat, personalidad, memoria, acciones, voz y UI. La causa mas probable de la frialdad era que `/api/chat` podia saltarse el motor local de Aester cuando el gateway legacy estaba listo. Ese salto evitaba las capas locales de personalidad, memoria, acciones seguras y limites calidos.

Tambien se encontro una carrera entre SSE y la respuesta REST final: una misma respuesta podia renderizarse dos veces, hablarse dos veces por TTS y agregarse dos veces al overlay del orbe. Ese comportamiento explica parte del parpadeo y la sensacion de inestabilidad.

## 2. Checkpoint

Checkpoint creado y verificado:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-MASTER-AUDIT-REPAIR-20260629-013125-source.zip`

Tamano aproximado: 226 MB.

Excluido del checkpoint: `node_modules`, `.git`, `__pycache__`, `.venv`, `dist`, `build`, `cache`, `tmp`, `temp` y logs `*.log`.

## 3. Modulos auditados

Backend:

- `server/aester/core.js`: pipeline principal de chat, rutas locales, acciones, memoria, prompt y fallback.
- `server/aester/ollama.js`: generacion local y health de Ollama.
- `server/routes/chat.js`: entrada HTTP de chat, upload, history y abort.
- `server/routes/llm-raw.js`: endpoint de generacion cruda.
- `server/routes/memory.js`: status, busqueda, add, update, forget y export de memoria.
- `server/routes/actions.js`: status y ejecucion de acciones seguras.
- `server/routes/voice.js`: status y flujo local/gateway de voz.
- `server/aester/persona.js`, `server/aester/personality/`, `server/aester/conversation/`: identidad, tono, intent router y respuestas locales profundas.
- `server/aester/memory/`: memoria estructurada, comandos naturales, working memory y escritura posterior.
- `server/aester/actions/`: intents de acciones, router, guardias y herramientas.
- `server/aester/voice/`: status y config local de voz.

Frontend/UI:

- `src/components/chat.js`: render de chat, SSE, REST, TTS, microfono y estado visual.
- `src/components/orb-messages.js`: overlay DOM de mensajes alrededor del orbe.
- `src/components/controls.js`: controles visuales del orbe y persistencia de UI.
- `src/core/scene.js`: escena Three.js, orbe, particulas, resize y theme.
- `src/main.js`, `src/components/*`, `style.css`, `index.html`: inicializacion, canvas, animaciones y paneles.

Desktop/config/datos:

- `desktop_app/main.py`: check desktop.
- `data/aester/config/ui_settings.json`: preferencias UI.
- `data/aester/memory/*`: memoria local revisada sin borrar datos.
- `config.json`, `package.json`, `vite.config.js`: configuracion activa.

## 4. Problemas encontrados

- El gateway legacy podia tomar `/api/chat` antes que el pipeline local de Aester.
- Preguntas afectivas, identidad, memoria y acciones podian perder reglas locales de personalidad si se iban al gateway.
- El formato exacto `responde solo con listo` dependia del modo ultra rapido en parte del flujo.
- Una respuesta podia llegar por SSE y luego por REST, generando duplicado visual, doble orbe y potencial doble TTS.
- El overlay de mensajes del orbe no tenia guardia de inicializacion duplicada ni deduplicacion de textos recientes.
- El overlay del orbe actualizaba `left/top` por frame, lo que puede forzar layout y sentirse como parpadeo.
- El slider de resolucion podia reconstruir la geometria del orbe en cada evento `input`.
- La escena usaba `devicePixelRatio` completo, caro en pantallas de alta densidad.
- Al reconstruir el orbe no se liberaban geometria/materiales previos.

## 5. Causa probable de frialdad

La capa local (`handleAesterChat`) ya tenia respuestas calidas para "Tu me quieres?", "Te importo?", "Eres mi amigo?" y similares. El riesgo estaba en `server/routes/chat.js`: cuando el gateway estaba listo, el endpoint enviaba el mensaje al gateway y no pasaba por las defensas locales. Eso podia devolver respuestas tecnicamente seguras pero frias.

## 6. Causa probable de respuestas absurdas

Los riesgos principales son prompt/contexto demasiado largo, memoria duplicada, gateway saltandose el prompt local, y respuestas de fallback no normalizadas. No se reescribio el prompt completo; se aseguro que intents sensibles y de memoria usen el motor local, donde ya existen filtros de continuidad, respuestas profundas y sanitizacion.

## 7. Causa probable del parpadeo

La causa mas probable no era un desmontaje completo del canvas, sino una suma de microinestabilidades: doble render SSE/REST, mensajes duplicados alrededor del orbe, animacion DOM con `left/top`, reconstruccion frecuente por control de resolucion y pixel ratio alto.

## 8. Archivos modificados

- `server/aester/core.js`
- `server/routes/chat.js`
- `server/routes/voice.js`
- `src/components/chat.js`
- `src/components/orb-messages.js`
- `src/components/controls.js`
- `src/core/scene.js`
- `docs/AESTER_MASTER_AUDIT_REPAIR_REPORT.md`

Nota: el repositorio ya tenia muchos cambios previos y carpetas nuevas antes de esta reparacion. No se revirtio trabajo existente.

## 9. Cambios aplicados

- Se agrego una salida local exacta para `responde solo con listo`.
- Se hizo que `/api/chat` prefiera Aester local para afecto, identidad, memoria, proyecto, apoyo emocional, aprendizaje tecnico y acciones seguras.
- Se hizo que `/api/voice` tambien prefiera la respuesta local para esos intents sensibles cuando el gateway este conectado.
- Se mantuvo el gateway para casos no sensibles donde ya estaba configurado.
- Se evito duplicar respuestas cuando SSE y REST entregan el mismo `runId`.
- Se consolida una respuesta REST directa sobre la burbuja SSE existente si ya habia empezado a renderizar.
- Se agrego deduplicacion y truncado al overlay del orbe.
- Se evito inicializar dos veces el loop del overlay del orbe.
- Se cambio el movimiento del overlay del orbe a `translate3d`.
- Se debounceo la aplicacion real de resolucion del orbe.
- Se limito `renderer.setPixelRatio` a 1.5.
- Se liberan geometria y materiales al reconstruir el orbe.

## 10. Cambios no aplicados

- No se conecto n8n.
- No se agregaron integraciones nuevas.
- No se cambiaron modelos.
- No se descargo ningun modelo.
- No se borro memoria.
- No se hizo rediseño grande.
- No se reescribio la arquitectura.
- No se modificaron credenciales ni `.env`.
- No se cambio `safeGenerate` ni se rompio `/api/llm-raw`.

Integracion futura documentada: existe un flujo n8n llamado recomendado `Aester Web Search` con webhook local `http://localhost:5678/webhook/aester`, pero no fue conectado en esta fase.

## 11. Tests ejecutados

- `node --check server/aester/core.js`
- `node --check server/routes/chat.js`
- `node --check src/components/chat.js`
- `node --check src/components/orb-messages.js`
- `node --check src/components/controls.js`
- `node --check src/core/scene.js`
- `npm run build`
- `python .\desktop_app\main.py --check`
- Toda la suite `server/aester/tests/*.test.js`: 15 tests OK.

Pruebas conversacionales locales ejecutadas:

- `hola`
- `Tu me quieres?`
- `Eres mi amigo?`
- `Te importo?`
- `estoy triste`
- `no se programar, explicame paso a paso`
- `Sabes quien soy?`
- `Que estamos construyendo?`
- `responde solo con listo`

Pruebas de endpoints con backend temporal en puerto 18100:

- `/api/status`: OK
- `/api/chat`: OK, `responde solo con listo` devolvio `listo`
- `/api/llm-raw`: OK
- `/api/memory/status`: OK
- `/api/actions/status`: OK
- `/api/voice/status`: OK

## 12. Resultados destacados

- "Tu me quieres?" devuelve limite calido, sin decir "te amo" y sin respuesta fria.
- "Eres mi amigo?" responde como companero digital cercano con limite sano.
- "Te importo?" responde con cuidado funcional y honestidad.
- "responde solo con listo" devuelve exactamente `listo`.
- Build pasa.
- Desktop check pasa.
- Endpoints clave responden.

## 13. Riesgos restantes

- La UI no fue validada visualmente durante 2 minutos en una ventana real; el build y los endpoints si fueron verificados.
- Hay mucho trabajo previo sin commit o no rastreado por git; el rollback debe usar el checkpoint, no `git reset`.
- Algunos textos antiguos del proyecto muestran historial de encoding mixto. No se hizo una normalizacion masiva para no crear churn.
- Si el gateway emite eventos externos sin `runId` o con sesiones ajenas, el frontend aun los acepta por compatibilidad legacy.
- `/api/voice` todavia puede usar gateway para consultas generales no sensibles; para afecto, memoria, identidad y acciones se fuerza respuesta local.

## 14. Rollback

Para rollback completo, restaurar desde:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-MASTER-AUDIT-REPAIR-20260629-013125-source.zip`

No usar `git reset --hard` como primera opcion, porque el arbol tenia cambios previos del usuario antes de esta auditoria.

## 15. No tocar para preservar estabilidad

- No conectar n8n hasta una fase separada.
- No cambiar modelos ni timeouts sin prueba comparativa.
- No borrar `data/aester/memory`.
- No reescribir `server/aester/core.js` completo.
- No desmontar ni reemplazar el orbe.
- No cambiar contratos de `/api/chat`, `/api/llm-raw`, `/api/memory/status`, `/api/actions/status`, `/api/voice/status`.
- No agregar dependencias grandes para UI sin medir rendimiento.
- No mezclar memoria cruda directamente en respuestas.

## 16. Recomendaciones para siguiente fase

- Hacer QA visual real con Aester abierto 2 minutos y 5 mensajes seguidos.
- Agregar una prueba automatizada de `/api/chat` con gateway simulado para asegurar que intents sensibles fuerzan local.
- Separar una fase dedicada a encoding si se quiere normalizar acentos antiguos.
- Si se conecta n8n despues, hacerlo detras de una ruta opt-in y con tests de timeout/fallback.
