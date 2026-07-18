# Aester Performance Fix - Plan de recuperacion

Fecha: 2026-06-18
Carpeta oficial: `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`

## Checkpoint de recuperacion

Checkpoint creado despues del reinicio/cierre de Codex:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Performance-Recovery-Checkpoint-20260618-223412.zip`

Este checkpoint conserva el estado antes de continuar la fase de rendimiento, voice-first y Nucleo ocultable.

## Reglas

- No migrar carpetas.
- No redisenar interfaz.
- No tocar el orbe central.
- No cambiar colores ni layout general.
- No instalar repositorios ni funciones pesadas nuevas.
- No agregar modelos.
- Priorizar fluidez, estabilidad y voz liviana.

## Diagnostico inicial

Posibles causas de lag detectadas:

- Backend cargaba herramientas premium desde `tools.js` aunque no se usaran.
- `premium-memory.js` importaba FlexSearch al cargar el backend.
- FlexSearch reconstruia el indice en cada busqueda.
- `core.js` consultaba memoria premium para cada mensaje, incluso mensajes simples.
- Ollama usaba `num_ctx=2048` y hasta 4 intentos de fallback por defecto.
- Web Speech tenia `interimResults=true`, actualizando el input con fragmentos parciales.
- El modo escucha continua existia; debia mantenerse apagado por defecto.
- Logs de voz/VAD podian ser repetitivos si se activaba ese modulo.
- Habia que terminar el toggle de `Nucleo de Aester` sin tocar el orbe.

## Plan de optimizacion

1. Crear configuracion central de rendimiento.
2. Exponer configuracion en `/api/status`.
3. Lazy-load de herramientas premium:
   - Semantic Scholar.
   - DOCX/PDF/TXT.
   - periodismo.
   - finanzas.
   - creatividad.
   - memoria premium.
4. Hacer FlexSearch lazy y cacheado.
5. Reducir memoria profunda para mensajes simples.
6. Reducir defaults de Ollama:
   - `num_ctx=1024`.
   - `num_predict=120`.
   - `timeout=20`.
   - `keep_alive=10m`.
   - `max_fallback_attempts=1`.
7. Optimizar microfono:
   - no procesar parciales.
   - debounce de wake word.
   - escucha continua apagada por defecto.
8. Voice-first liviano:
   - saludo inicial breve con cooldown.
   - wake word opcional.
   - modo silencio respetado.
9. Completar `Nucleo de Aester` ocultable:
   - ocultar solo `.info-center`.
   - mantener orbe visible.
   - mantener audio/clima visible cuando corresponda.
   - persistir en localStorage.
10. Verificar build, endpoints, procesos y UI.

## Fuera de alcance

- Multi-Brain.
- Council Mode.
- descarga de modelos.
- VAD continuo pesado por defecto.
- cambios visuales del orbe.
- redisenos de paneles.
