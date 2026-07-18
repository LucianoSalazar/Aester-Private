# Aester Desktop Experience Stabilization

Fecha: 2026-06-24

## Alcance

Esta fase estabiliza tres puntos concretos de la experiencia desktop:

- microfono en ventana PySide6/QWebEngine;
- persistencia de configuracion visual existente;
- reduccion de flicker al abrir o recargar.

No se cambio `safeGenerate`, `/api/chat`, `/api/llm-raw`, Multi-Brain, Security Layer, layout, colores base ni diseno del orbe.

## Checkpoint

Checkpoint creado antes de modificar:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Desktop-Experience-Stabilization-20260624-181953.zip`

## Cambios realizados

- `desktop_app/main.py`
  - Inyecta `window.__AESTER_DESKTOP_APP__`.
  - Inyecta `window.__AESTER_DESKTOP_VOICE_BRIDGE__` como puente preparado.
  - Marca que STT nativo desktop aun no esta activo.
  - Precarga `data/aester/config/ui_settings.json` en `localStorage` al abrir la ventana.
  - Mantiene permisos de microfono fisico solo para origen local.
  - Mejora logs de permisos de media.

- `server/routes/ui-settings.js`
  - Nuevo endpoint local `GET /api/ui-settings`.
  - Nuevo endpoint local `POST /api/ui-settings`.
  - Guarda settings en `data/aester/config/ui_settings.json`.
  - Valida hue, controles, input oculto y nucleo oculto.

- `server/index.js`
  - Monta la ruta `ui-settings`.

- `src/components/ui-settings.js`
  - Nueva capa de persistencia UI.
  - Usa `localStorage` primero.
  - Sincroniza con backend local si esta disponible.
  - No bloquea UI si el backend no responde.

- `src/components/chat.js`
  - El microfono ya no se deshabilita solo por estar en desktop.
  - Primero detecta si existe Web Speech API.
  - Si no existe, muestra fallback limpio y mantiene input usable.
  - Persiste visibilidad del input.

- `src/components/controls.js`
  - Restaura sliders visuales desde settings.
  - Persiste controles existentes.
  - Aplica valores al motor visual despues de crear la escena.

- `src/components/nucleus-toggle.js`
  - Persiste estado visible/oculto del Nucleo de Aester.
  - Elimina listener duplicado del toggle.

- `src/config/theme.js`
  - Lee hue desde settings.
  - Evita disparar reconstruccion visual cuando el hue no cambia.
  - Persiste hue en la capa nueva y mantiene claves legacy.

- `src/core/scene.js`
  - Toma colores CSS antes de crear luces/geometria inicial.
  - Reduce reconstruccion visible durante el arranque.

- `src/main.js`
  - Carga settings antes de inicializar tema.
  - Aplica controles visuales despues de `initScene()`.

- `index.html`
  - Agrega bootstrap temprano de variables CSS de tema para evitar flash inicial.

## Estado final

- Aester web abre en `http://127.0.0.1:8001/`.
- Backend responde en `http://127.0.0.1:9999/`.
- `/api/status`, `/api/model-status` y `/api/ui-settings` responden.
- El input sigue editable despues de probar microfono.
- El orbe/canvas sigue visible.
- Input y nucleo guardan estado final.
- La app desktop arranca con `python .\desktop_app\main.py`.

## Pruebas ejecutadas

- `npm run build`
- `node --check` en archivos JS modificados.
- `python .\desktop_app\main.py --check`
- `python .\desktop_app\main.py` iniciado en prueba controlada y cerrado.
- `GET http://127.0.0.1:8001/`
- `GET http://127.0.0.1:9999/api/status`
- `GET http://127.0.0.1:9999/api/model-status`
- `GET http://127.0.0.1:9999/api/ui-settings`
- `POST http://127.0.0.1:9999/api/chat` con `hola`
- `POST http://127.0.0.1:9999/api/llm-raw` con `prompt`
- Prueba visual web a 1280x820:
  - input editable;
  - mic no bloquea;
  - no overlays activos;
  - body sin opacity/filter/pointer-events peligrosos;
  - nucleo visible;
  - canvas del orbe presente;
  - settings persisten tras recarga.

## Nota operativa

Si ya habia un backend viejo vivo antes de esta fase, hay que reiniciarlo una vez para cargar `/api/ui-settings`. Durante esta implementacion se reinicio el proceso Node que escuchaba en `9999` y se dejo Vite en `8001` activo.
