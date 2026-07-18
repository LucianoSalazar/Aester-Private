# Reparación de memoria — Fase 0: runtime real

Fecha: 2026-07-16 (America/Santiago)

## Protección

- Proyecto auditado: `D:\Aester\Aester_Activo`.
- Árbol prohibido no tocado: `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`.
- Backup completo previo: `D:\Aester\Backups\memory-repair-fase-0-2026-07-16_152016`.
- Backup verificado: 71.038 archivos, 3.724.112.555 bytes, sin errores de copia.
- Rama creada antes del diagnóstico: `memoria-repair-fase-0-runtime`.
- Configuración verificada: `model_reasoning_effort = "xhigh"`.

## Git y procedencia

- HEAD inicial auditado: `2a336542d73b30aff3d3b5de7d7c4f6749470e33`.
- Los commits reportados existen y están en la ascendencia exacta: `874b898`, `03a37ae`, `392ce18`, `d687571`, `2a33654`.
- El árbol ya estaba ampliamente sucio antes de esta reparación; esos cambios fueron preservados y no se incluyeron en este commit.
- Durante la auditoría, el frente paralelo conocido de Presence agregó `02e9771` (`feat(ui): activar interfaz de constelación recuperada`) sobre la rama compartida. Se verificó que dejó de escribir y se preservó intacto. Sus archivos permanecen fuera del alcance de memoria/identidad.

## Procesos y puertos

Se detectó que los procesos anteriores no respondían de forma fiable. Se detuvieron únicamente los PIDs del frontend/backend obsoletos y se reinició con los entrypoints del proyecto.

Estado final observado:

| Puerto | PID | Inicio | Comando | Resultado |
|---|---:|---|---|---|
| 8001 | 28096 | 2026-07-16 15:26:56 | `node node_modules/vite/bin/vite.js --port 8001 --host 127.0.0.1` | un solo listener |
| 9999 | 27200 | 2026-07-16 15:31:56 | `node --env-file=.env server/index.js` | un solo listener |

- `GET /api/status`: HTTP 200.
- `GET /api/memory/status`: HTTP 200.
- `/api/health` no es un endpoint de salud: cae en el fallback del SPA y devuelve HTML. No se usa como prueba de backend.
- El backend activo fue relanzado por el supervisor de Presence; esto no crea una segunda escucha.

## Frontend servido y caché

- Vite 7.3.1 informó listo en 2,288 s.
- Primera carga fría observada: lenta; cargas calientes posteriores: 951 ms, 332 ms y 320 ms, todas HTTP 200.
- El HTML servido contiene la inyección HMR de Vite y reescrituras de rutas esperables; por eso no tiene hash idéntico al `index.html` fuente, pero su estructura corresponde al archivo actual y no a un bundle viejo.
- `dist/index.html` fue reconstruido por el frente de Presence a las 15:45:15.
- No se encontró evidencia suficiente de un build antiguo en caché; no se purgó QWebEngine ni se modificó Presence.

## Variables relevantes

No están definidas en `.env` ni en el proceso activo las variables `AESTER_USER_ID`, `SESSION_ID`, `CONVERSATION_ID`, `MEMORY_DIR`, `EXECUTIVE_DB`, `MEMORY_NAMESPACE`, `CHANNEL`, `SOURCE` o `NODE_ENV`. La identidad y las sesiones dependen, por tanto, de valores generados o de fallbacks de aplicación. Los secretos existentes no se registraron.

## Verificación visual real

La aplicación abrió en `http://127.0.0.1:8001/` usando el navegador integrado:

- título: `Aester`;
- dashboard, chat, clima, música y controles renderizados;
- sin errores ni advertencias en la consola del navegador;
- la conversación visible contiene una respuesta histórica que empieza con `Maximo, ...`, evidencia directa de contaminación de identidad;
- una interacción automática de arranque mostró `El motor local tardó demasiado en responder. Puedo intentarlo nuevamente.`, compatible con degradación de Ollama, no con un fallo de carga del frontend.

## Conclusión

Los fallos de identidad/memoria no se explican por listeners duplicados al cierre de esta fase ni por un frontend 8001 desactualizado. La ausencia de identidad/sesión configurada y el nombre contaminado visible justifican capturar en Fase 1 el request real y los identificadores resueltos a lo largo de todo el recorrido.
