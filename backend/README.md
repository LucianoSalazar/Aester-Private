Backend runtime
===============

El backend activo de Aester vive en `server/`.

Capacidades migradas:
- `server/aester/`: memoria, personalidad, Ollama, herramientas y automatizaciones.
- `server/routes/`: chat, memoria, estado, agenda, skills y automatizaciones.
- `server/index.js`: arranque local sin exigir OpenClaw Gateway cuando no hay token.

Esta carpeta existe como punto de organizacion para la migracion, sin duplicar codigo runtime.
