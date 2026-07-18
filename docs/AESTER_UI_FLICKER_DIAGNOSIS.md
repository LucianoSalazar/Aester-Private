# Aester UI Flicker Diagnosis

Fecha: 2026-06-24

## Sintomas revisados

- Flash de color al abrir o recargar.
- Posible parpadeo por aplicar tema dos veces.
- Posible reconstruccion visual de Three.js al sincronizar tema despues de crear el orbe.
- Settings visuales que dependian solo de `localStorage` y podian cambiar por puerto/origen.

## Causas encontradas

1. `style.css` arranca con variables CSS base antes de que `theme.js` aplique el hue guardado.
2. `main.js` llamaba `initTheme()` antes y despues de `initScene()`.
3. `scene.js` creaba luces/geometria antes de leer los colores CSS actuales.
4. Los controles visuales no tenian una capa persistente comun.
5. El estado de input/nucleo dependia de claves sueltas en `localStorage`.

## Correcciones aplicadas

- `index.html`
  - Agrega bootstrap temprano que calcula variables CSS desde `aester-ui-settings-v1` o claves legacy.
  - Evita el flash inicial de color antes de cargar `style.css`.

- `src/config/theme.js`
  - `setThemeHue()` es idempotente.
  - Si el hue no cambia, no dispara eventos ni reconstruccion visual.
  - Sigue manteniendo `aester-theme-hue` y `jarvis-theme-hue`.

- `src/core/scene.js`
  - Ejecuta `updateThemeColors()` antes de crear luces y objetos iniciales.
  - El orbe mantiene su diseno, animacion y materiales.

- `src/main.js`
  - Carga settings antes de inicializar tema.
  - Aplica controles visuales despues de crear la escena.

- `src/components/ui-settings.js`
  - Centraliza lectura/escritura de settings.
  - Usa `localStorage` como primera capa.
  - Sincroniza con `data/aester/config/ui_settings.json` si el backend esta activo.

## Persistencia validada

Archivo creado/actualizado:

`data/aester/config/ui_settings.json`

Valores cubiertos:

- `themeHue`
- `controls.rotation`
- `controls.resolution`
- `controls.distortion`
- `controls.reactivity`
- `controls.sensitivity`
- `chatInputHidden`
- `nucleusHidden`

## Pruebas visuales

Prueba a 1280x820:

- canvas del orbe presente;
- input editable;
- nucleo visible tras recarga;
- input visible tras recarga;
- hue guardado en `200` y restaurado tras recarga;
- `body` sin filtro, opacidad baja ni bloqueo de clicks;
- no se detectaron overlays de voz activos.

## Riesgos pendientes

- Si el backend viejo sigue corriendo desde antes de este cambio, `/api/ui-settings` no existe hasta reiniciar ese proceso Node.
- QWebEngine puede no soportar Web Speech API; eso no es flicker, es limitacion de reconocimiento de voz.

## Estado final

La interfaz conserva su layout, colores efectivos, paneles y orbe. La estabilizacion reduce el parpadeo de arranque y evita que cambios visuales existentes se pierdan al cerrar o reabrir.
