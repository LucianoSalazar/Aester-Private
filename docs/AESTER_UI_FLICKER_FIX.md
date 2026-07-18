# Aester UI Flicker Fix

Fecha: 2026-06-25

## Causa raiz

El parpadeo venia de tres puntos:

- `src/main.js` inicializaba el orbe con valores visuales por defecto y despues aplicaba `ui_settings`, lo que podia recrear geometria al arrancar.
- `src/core/scene.js` reconstruia el objeto del orbe y las particulas al cambiar tema o al reaplicar controles visuales aunque el valor no hubiera cambiado.
- `src/config/config-loader.js` podia esperar demasiado por `/api/config`; si el backend estaba lento, el overlay de carga quedaba visible mas tiempo del necesario.

## Correccion

- Se cargan `distortion` y `resolution` antes de `initScene()`.
- `setDistortion()` y `setResolution()` no hacen nada si el valor no cambio.
- El listener de `theme-change` queda instalado una sola vez.
- El cambio de tema ya no reconstruye el orbe ni las particulas; solo actualiza colores/materiales existentes.
- `loadConfig()` usa timeout corto y fallback local para que el arranque no dependa de una API lenta.

## Archivos modificados

- `src/main.js`
- `src/core/scene.js`
- `src/config/config-loader.js`
- `data/aester/logs/ui_flicker_debug.log`

## Pruebas visuales

- `http://localhost:8001/` abre.
- El overlay pasa de carga a oculto.
- `#three-container` mantiene un solo canvas del orbe.
- El input queda habilitado y conserva foco al escribir.
- La app se mantuvo abierta 3 minutos sin remount del canvas, sin overlay pegado y sin errores de consola de la app.

## Rollback

Restaurar desde el checkpoint:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-UI-Flicker-And-Safe-Actions-20260625-165102.zip`

No se hizo rollback total durante esta fase.
