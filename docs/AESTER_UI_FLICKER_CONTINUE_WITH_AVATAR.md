# AESTER UI Flicker Continue With Avatar

Fecha: 2026-07-02

## Alcance

Esta ronda continuo el fix de interfaz con la regla nueva de mantener Desktop cargando Vite en `http://127.0.0.1:8001/`. No se volvio a usar el modo normal por `dist` ni `http://127.0.0.1:9999/` como frontend.

## Checkpoint

Checkpoint previo a los cambios:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-UI-FLICKER-CONTINUE-WITH-AVATAR-20260702-012613-source.zip`

## Estado Base Restaurado

La UI base fue verificada con el personaje/avatar visible antes de continuar:

`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\avatar-before-fix-28s.png`

La ruta requerida tambien existe:

`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\avatar-before-fix.png`

Esa primera captura corresponde al preloader temprano; por eso se agrego la captura de 28 segundos como confirmacion visual de la interfaz restaurada con avatar.

## Clasificacion Del Parpadeo

El problema restante no era una perdida permanente del avatar ni un problema de `dist`. La clasificacion objetiva fue:

- Durante arranque/reload existia un estado transitorio `preloader -> halo/orbe sin personaje -> UI completa con personaje`.
- La evidencia concreta del estado incorrecto esta en:
  `D:\Aester\Aester_Activo\tmp\ui-flicker-continue\before-frames-restored\frame-05.png`
- La recuperacion posterior del avatar esta en:
  `D:\Aester\Aester_Activo\tmp\ui-flicker-continue\before-frames-restored\frame-09.png`
- En una recarga forzada posterior se confirmo que la esfera transitoria tambien podia venir del visualizador circular legacy antes de que la UI completa estuviera lista:
  `D:\Aester\Aester_Activo\tmp\ui-flicker-continue\after-reload-frames\frame-05.png`

## Causa Raiz

La causa raiz encontrada fue orden de pintado asincronico de capas visuales iniciales:

- `AvatarPresence` podia pintar halo/glass antes de que la imagen activa del personaje estuviera decodificada.
- `.circular-visualizer`, que existe en el HTML inicial, podia pintarse solo durante reload antes de que sidebar/chat/avatar estuvieran listos.

Eso hacia que, en arranques o reloads de Vite/HMR, el usuario viera una esfera como si hubiera reemplazado al personaje, aunque el avatar terminara apareciendo despues.

## Correccion Aplicada

Archivos modificados:

- `D:\Aester\Aester_Activo\index.html`
- `D:\Aester\Aester_Activo\style.css`
- `D:\Aester\Aester_Activo\src\ui\avatar\avatar-presence.js`
- `D:\Aester\Aester_Activo\src\ui\theme\theme.css`

Cambios:

- `index.html` marca inicialmente el avatar como `is-avatar-pending`.
- `style.css`, que carga antes que `theme.css`, oculta el avatar pendiente y el visualizador circular hasta que la UI este lista.
- `avatar-presence.js` ahora espera que la imagen activa inicial este lista (`complete/naturalWidth`, `decode()` o `onload/onerror`) antes de liberar el estado visual completo.
- Despues de preparar y precargar assets, `AvatarPresence` quita `is-avatar-pending`, agrega `is-avatar-visible` y marca `body.aester-ui-ready`.
- `theme.css` mantiene una segunda barrera visual para halo/glass/sprite y circular visualizer mientras falta el estado listo.

La correccion no apaga el halo, no elimina el personaje y no cambia el host frontend. Solo evita que las capas decorativas se muestren solas antes de la imagen del avatar.

## Vite / Desktop

`desktop_app/main.py` sigue usando Vite como frontend:

- `FRONTEND_PORTS = [8001, 8002, 8003]`
- `start_frontend_if_needed()`
- log verificado: `Frontend already running at http://127.0.0.1:8001/`

No se restauro el modo normal de `dist`/`9999`.

## Sistemas No Tocados

No se modificaron en esta ronda:

- Voice
- Emojis
- Telegram
- n8n
- Starter V2
- Finance
- Drive
- Memoria
- Modelos
- `/api/chat`
- `safeGenerate`
- Personalidad

## Evidencia Posterior

Captura requerida posterior al fix:

`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\avatar-after-fix.png`

Secuencia posterior inmediata inicial:

`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\after-frames\frame-00.png`
hasta
`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\after-frames\frame-07.png`

Recarga forzada final, con frames rapidos del tramo sensible:

`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\after-reload-frames-v3\frame-00.png`
hasta
`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\after-reload-frames-v3\frame-25.png`

Prueba sostenida final de aproximadamente 30 segundos en app real:

`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\after-final-30s-frames\frame-00.png`
hasta
`D:\Aester\Aester_Activo\tmp\ui-flicker-continue\after-final-30s-frames\frame-10.png`

Resultado visual: el personaje/avatar permanece visible con el halo como capa de fondo durante uso estable. En recarga forzada ya no aparece la esfera/visualizador circular solo; el tramo intermedio queda como fondo transitorio y la UI vuelve con el avatar visible.

## Verificacion Tecnica

- `node --check D:\Aester\Aester_Activo\src\ui\avatar\avatar-presence.js` paso sin errores.
- `http://127.0.0.1:8001/` responde con Vite (`/@vite/client` presente).
- `http://127.0.0.1:8001/assets/avatars/aester-normal.webp` responde `200`.

## Rollback Selectivo Si Fuera Necesario

Para revertir solamente este fix visual:

- Quitar `is-avatar-pending` del `section.avatar-presence` en `index.html`.
- Quitar el bloque base de `style.css` que oculta `.circular-visualizer` y `.avatar-presence.is-avatar-pending`.
- Quitar `waitForImageReady()` y sus llamadas en `src\ui\avatar\avatar-presence.js`.
- Quitar `root.classList.remove('is-avatar-pending')`.
- Quitar `root.classList.add('is-avatar-visible')`.
- Quitar `document.body.classList.add('aester-ui-ready')`.
- Quitar los bloques CSS `body.aester-skin-final .avatar-presence:not(.is-avatar-visible) ...` y `body.aester-skin-final:not(.aester-ui-ready) .circular-visualizer` en `src\ui\theme\theme.css`.

No hace falta tocar `desktop_app/main.py`, Finance, Drive, voz, emojis ni backend para revertir este cambio.
