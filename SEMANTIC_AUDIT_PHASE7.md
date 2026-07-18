# Auditoría semántica — Fase 7: suite dorada y prueba real

Fecha: 2026-07-14

Estado: **suite automática completa; sesión manual con voz de Luciano pendiente**.

## Suite dorada automática

| Bloque | Resultado |
|---|---:|
| Órdenes con transcripción correcta | 15/15 |
| Frases conversacionales que no deben convertirse en acción | 5/5 |
| Paridad `/api/chat` web/hotword/clic/hotkey/directo, posterior a captura | 5/5 |
| Comandos de ciclo de vida | 8/8 |
| Frase sin pausa `Aesterabre Spotify` | 1/1 |
| Guardia de baja confianza | 1/1 |
| Handlers declarados pero ausentes | 0 |
| Nombres de acciones duplicados | 0 |

La paridad de canal inyecta el mismo texto después de la etapa de captura. Prueba el recorrido semántico común y el backend real, pero no reemplaza una prueba física de micrófono.

## Acciones vivas ejecutadas una sola vez

- Spotify: `Spotify.exe` observado; la respuesta no afirmó que la vista interna cambiara.
- Chrome: `chrome.exe` observado.
- Gmail, Calendar, interfaz y YouTube: despacho aceptado con Chrome/navegador observado; la respuesta declaró que no podía confirmar la pestaña.
- Volumen arriba y abajo: Windows aceptó la tecla multimedia; el nivel final no se afirmó.
- Hora: reloj local observado.
- Estado n8n: `/healthz` HTTP 200.
- Clima: respuesta real del flujo n8n existente, sin modificarlo.

## Matriz de errores automática

| Categoría | Resultado automático | Límite |
|---|---:|---|
| Activación perdida | 0/10 en SAPI sintético | falta voz humana real |
| STT incorrecto | 1/10 semántico en SAPI sintético | fallo: Chrome → `abrecromb` |
| Intención incorrecta con texto correcto | 0/15 | validado |
| Acción incorrecta con texto correcto | 0/15 | validado |
| Acción declarada sin handler | 0 | validado |
| Respuesta no relacionada en paridad | 0/5 | validado |
| Caída silenciosa a conversación | 0/15 | validado |
| Acción duplicada en inventario | 0 | validado |

## Evidencia de voz humana disponible

La muestra previa del usuario contiene cuatro activaciones: tres turnos completos y uno sin voz. Es evidencia útil para hallar errores, pero no satisface el mínimo solicitado de 15–25 frases ni permite afirmar todavía 90% de recall/STT de voz humana.

## Bloque pendiente, no sustituible por automatización

Luciano debe pronunciar entre 15 y 25 frases con el micrófono real. Durante esa ventana se habilitará contenido literal solo para la transcripción y respuesta; no se guardará audio. Al terminar se deshabilitará inmediatamente y se calcularán recall, equivalencia semántica, matriz de errores, segundo turno inmediato y turno posterior al TTS.
