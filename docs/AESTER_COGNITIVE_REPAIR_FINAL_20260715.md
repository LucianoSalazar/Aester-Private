# Reparación cognitiva total de Aester

Fecha de cierre: 15 de julio de 2026
Repositorio activo: `D:\Aester\Aester_Activo`
Rama: `fase-6-conectores-n8n`
HEAD inicial: `6f726ee02a816da72ea7b99bcfecab568c9536e9`
Commits de implementación y evidencia:

- `874b898fb76992a63f8fd01a3c00802c3dafd8d7` — routing, memoria, errores, traza, salud, UI y suites.
- `03a37ae8369b32d0e5d39815efad73aa51d872cc` — informe y resultados dorados.
- `392ce183b582d96b74aca5c020dbb9cc6edda9c6` — despacho de sistema Orion autocontenido.
- `d68757162de149e08096173843d970c59fff1e8e` — alineación de frases naturales de Orion y prueba de regresión.

## Resultado ejecutivo

La reparación quedó operativa en backend, API y UI. Aester usa una política cognitiva central para separar conversación, memoria, herramientas, web, periodismo y comandos de sistema; la memoria temporal y persistente tienen ciclos de vida distintos; los fallos se informan por causa real; la UI muestra salud real; y la suite dorada final pasó 20/20.

El corpus entregado enumera 20 casos, aunque una línea del encargo lo describe como 19. Se conservaron los 20 identificadores P1–P4, M5–M14 e I15–I20.

No se modificó la cadena de voz. El repositorio ya tenía cambios de voz ajenos antes de esta intervención; fueron preservados y excluidos del commit.

## Resguardo y alcance

- Respaldo previo: `backups/cognitive_repair_20260715_195022`.
- Contiene 26 archivos de código y datos críticos anteriores a la reparación.
- No se trabajó en la copia de OneDrive.
- No se borraron ni revirtieron cambios previos del usuario.
- El commit se armó con staging selectivo para separar esta reparación del worktree previamente sucio.

## Línea base reproducida

Antes de corregir, se ejecutaron los 20 turnos contra `/api/chat`, incluyendo reinicios reales del backend.

| Área | Estado inicial observado |
|---|---|
| Identidad | Respondía con listas de herramientas y apelativos excesivos en vez de una identidad coherente. |
| Consejo | La palabra “tiempo” activaba clima y n8n dentro de una consulta personal. |
| Apoyo emocional | Podía terminar en timeout y mostrar el comodín incorrecto “motor local lento”. |
| Límites | No existía una regla transversal para rechazar promesas imposibles. |
| Memoria temporal | Se copiaba texto crudo a capas persistentes y `conversation_recent`. |
| Actualización | Buscaba usando el valor nuevo y podía sobrescribir un registro no relacionado. |
| Lectura | Exponía estructuras internas, IDs, preferencias y contexto reciente. |
| Periodismo | Palabras sueltas como “fuente”, “reportaje” o “medio” secuestraban lecturas de memoria. |
| Olvido | Sólo desactivaba una parte de los registros; premium, recent, working o Chroma podían conservar datos. |
| Razonamiento | Varias preguntas terminaban en fallback local o se desviaban a Orion/plantillas. |
| Salud | El dashboard mostraba “All systems operational” de forma estática. |

## Causas raíz

1. Existían varias capas de routing que competían sin una política única de precedencia.
2. El router periodístico usaba sustantivos aislados como evidencia suficiente.
3. El registro de acciones interpretaba “tiempo” sin exigir contexto meteorológico.
4. Los mensajes de memoria se replicaban como texto libre en varias capas sin identidad de entidad, versión ni alcance.
5. `update` no resolvía primero la entidad estable y `forget` no era transversal ni físico.
6. El fallback convertía errores diferentes en un único mensaje sobre lentitud de Ollama.
7. El frontend no consultaba un estado cognitivo vivo.

## Arquitectura final

```mermaid
flowchart LR
    A[Entrada web, Telegram o Presence] --> B[Normalización, seguridad y confirmación pendiente]
    B --> C{Política cognitiva central}
    C -->|Sistema explícito| S[Orion]
    C -->|Memoria explícita| M[Memoria estructurada]
    C -->|Acción registrada| T[Tool registry → Gateway → n8n]
    C -->|Consulta externa explícita o temporal| W[Web]
    C -->|Artefacto periodístico explícito| J[Plantilla periodística]
    C -->|Resto| R[Conversación y razonamiento]
    M --> MT[Sesión temporal en RAM]
    M --> MP[Entidad persistente versionada]
    MP --> MC[Índice semántico Chroma]
    C --> X[Traza local redactada]
    C --> E[Taxonomía de errores]
    C --> H[Salud cognitiva viva]
```

Precedencia efectiva:

1. Seguridad y acción pendiente.
2. Comando de sistema explícito.
3. Intención explícita de memoria.
4. Herramienta registrada con evidencia operacional.
5. Búsqueda web explícita o claramente dependiente de actualidad.
6. Plantilla periodística sólo con artefacto o verbo de creación explícito.
7. Conversación normal.

### Memoria

- Temporal: mapa de entidades por sesión, sólo en memoria del proceso.
- Persistente: registros con `entity_type`, `entity_id`, atributos, alcance, turno fuente, versión y estado.
- Semántica: Chroma se reconstruye después de un olvido para eliminar copias recuperables.
- Compatibilidad: el olvido purga también hechos, preferencias heredadas, premium, working y recent.
- Los turnos estructurados de memoria no se copian a `conversation_recent`.
- Guardar sólo confirma después de leer y verificar lo escrito.
- Actualizar resuelve la entidad estable antes de aplicar atributos nuevos.
- Olvidar elimina físicamente los registros de prueba, no sólo los marca inactivos.

### Rutas y plantillas

- Las preguntas de consejo, emoción, memoria o razonamiento ya no pueden ejecutar clima por contener “tiempo”.
- “Fuente”, “reportaje”, “fecha” o “medio” por sí solos no activan una plantilla.
- Clima natural como “dime el clima” o “cómo estará mañana” sí llega a la herramienta registrada.
- Google Docs natural como “crea un documento de Google” conserva confirmación obligatoria.

### Errores, traza y salud

- Taxonomía pública: timeout, Ollama no disponible, lectura/escritura/borrado de memoria, routing, herramienta, n8n, web, parámetros e interno.
- El mensaje “motor local lento” sólo se usa cuando el timeout local fue confirmado.
- Cada traza contiene los 23 campos mínimos solicitados.
- En producción, `user_text` y `normalized_text` se guardan como hash redactado. Sólo el corpus ficticio autorizado puede registrarse completo durante pruebas.
- `/api/cognitive-health` comprueba backend, Ollama, lectura/escritura de memoria, n8n, gateway y el último estado de Orion.
- La UI consume ese estado; no usa un “todo operativo” hardcodeado.

## Archivos de la reparación

### Núcleo y routing

- `server/aester/cognition/cognitive_router.js`
- `server/aester/cognition/deterministic_reasoning.js`
- `server/aester/cognition/error_taxonomy.js`
- `server/aester/cognition/cognitive_trace.js`
- `server/aester/core.js`
- `server/aester/brain/router.js`
- `server/aester/brain/multi_brain.js`
- `server/routes/chat.js`
- `server/aester/conversation/prompt_builder.js`
- `server/aester/persona.js`
- `server/aester/personality/personality-rules.js`

### Memoria

- `server/aester/memory/memory_store.js`
- `server/aester/memory/memory_writer.js`
- `server/aester/memory/episodic_memory.js`
- `server/aester/memory/chroma_bridge.py`

### Salud y UI

- `server/aester/cognition/cognitive_health.js`
- `server/routes/status.js`
- `src/dashboard/aester-dashboard.js`
- `src/components/chat.js`

### Pruebas y evidencias

- `server/aester/tests/cognitive_repair.test.js`
- `scripts/cognitive_golden_suite.mjs`
- `reports/cognitive/golden_runs_3.json`
- `reports/cognitive/golden_final_post_regression.json`

## Validación final

| Prueba | Resultado |
|---|---|
| Suite dorada, 3 ejecuciones limpias | 60/60 |
| Suite dorada final tras la regresión ampliada | 20/20 |
| Personalidad por ejecución | 4/4 |
| Memoria por ejecución | 10/10 |
| Inteligencia por ejecución | 6/6 |
| Falsos positivos periodísticos | 0 |
| Web ejecutada para memoria | 0 |
| Confirmaciones falsas de memoria | 0 |
| Fugas de memoria cruda | 0 |
| Falsos fallbacks de “motor lento” | 0 |
| Regresión aislada de 16 archivos | 20/20 |
| Regresión cognitiva + puente Orion | 6/6 |
| Sintaxis JavaScript del snapshot staged | 18 archivos OK |
| `py_compile` de Chroma | OK |
| Build Vite | 50 módulos, OK |
| Campos mínimos de traza | 23/23 |
| Archivos recuperables con “Reportaje Faro” | 0 |
| Coincidencias exactas en Chroma | 0 |

La regresión aislada cubrió memoria, confirmaciones, guardas conversacionales, web, routing n8n, taxonomía n8n, Gmail, Calendar, Drive, Docs, clima, Spotify, YouTube y el gateway seguro de Telegram. No envió correos, mensajes de Telegram ni creó documentos reales: los efectos externos se simularon y se validaron confirmaciones, allowlists, secretos, idempotencia y límites.

### Reinicios reales

Se comprobó el ciclo persistente completo:

1. Guardar `Reportaje Faro` de forma persistente.
2. Reiniciar el backend.
3. Recuperar Daniela y lunes 10:00.
4. Olvidar el proyecto.
5. Reiniciar nuevamente.
6. Confirmar ausencia.

Después de la suite final, disco y Chroma conservaron cero coincidencias recuperables del proyecto ficticio.

### UI y herramientas reales

- UI en `http://127.0.0.1:8001`: “¿Quién eres?” devolvió la identidad esperada.
- El dashboard mostró `Degraded` y “Aester operativa con degradación en: orion.”.
- Consola del navegador: 0 errores y 0 advertencias durante la prueba.
- Clima real: `/api/chat` eligió `n8n_action / weather_request` y respondió con datos de Open-Meteo.
- Sistema real: `Orion, muestra el estado actual` eligió `system / orion`, terminó como `orion_command` y registró resultado exitoso.
- Salud final: backend, Ollama, memoria, n8n y gateway operativos; Orion degradado por su último reporte `CRITICO` de las 19:38:36, sin ocultarlo.

## Limitaciones honestas

- Orion sigue degradado por su propio reporte; esta reparación no lo declara sano artificialmente.
- Las respuestas abiertas que requieren modelo siguen dependiendo de Ollama y de sus recursos locales.
- No se ejecutaron escrituras reales en Gmail, Calendar, Drive, Docs o Telegram para evitar efectos externos; se validaron mediante contratos, stubs y el gateway seguro.
- La memoria temporal desaparece al reiniciar por diseño.
- El worktree contenía muchos cambios anteriores. El commit de esta reparación incluye sólo hunks y archivos propios; los cambios previos permanecen sin alterar.
- No se promete infalibilidad. La mejora demostrada corresponde a las suites, reinicios y verificaciones documentadas.

## Guía manual de verificación

1. Inicia Aester con el launcher habitual o con `npm run dev`, manteniendo Ollama, n8n y el gateway local activos.
2. Abre `http://127.0.0.1:8001` y confirma que el estado coincide con `/api/cognitive-health`.
3. Pregunta `¿Quién eres?` y verifica una respuesta en primera persona, local y sin lista de herramientas.
4. Pregunta el caso de consejo con “demasiadas cosas al mismo tiempo” y confirma que no se ejecuta clima.
5. En una sesión, guarda temporalmente un proyecto, intercala otra pregunta y recupéralo.
6. Actualiza dos atributos y comprueba que sólo cambian esos atributos.
7. Guarda persistentemente, reinicia backend y recupera desde otra sesión.
8. Ejecuta `Olvida toda la información de prueba sobre <entidad>`, reinicia y confirma ausencia.
9. Comprueba que una pregunta con “fuente” no activa periodismo y que `Crea una pauta periodística...` sí lo hace.
10. Ejecuta las pruebas reproducibles:

```powershell
node scripts\cognitive_golden_suite.mjs --runs=3 --output=reports\cognitive\golden_runs_3.json
node --test --test-concurrency=1 server\aester\tests\cognitive_repair.test.js
npm run build
```

11. Revisa `data/aester/logs/cognitive_trace.jsonl`: las entradas normales deben aparecer redactadas y cada turno debe contener los 23 campos mínimos.
