# Aester Microphone Desktop Diagnosis

Fecha: 2026-06-24

## Resultado del diagnostico

La causa principal es una combinacion de dos factores:

1. QWebEngine no garantiza Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`).
2. `src/components/chat.js` deshabilitaba el microfono automaticamente cuando detectaba `window.__AESTER_DESKTOP_APP__ === true`.

Eso hacia que la app desktop mostrara el fallback aunque el permiso fisico de microfono estuviera bien configurado.

## Permiso fisico vs reconocimiento de voz

`desktop_app/main.py` ya tenia manejo de permisos de media. Se mantuvo y se hizo mas explicito:

- permite `MediaAudioCapture` solo para `localhost`, `127.0.0.1` o `::1`;
- deniega cualquier origen no local;
- escribe logs en `data/aester/logs/desktop_app.log`.

Esto solo cubre captura fisica de audio. No significa que QWebEngine tenga Web Speech API o STT nativo disponible.

## Correccion aplicada

`src/components/chat.js` ahora:

- detecta primero si existe `SpeechRecognition` o `webkitSpeechRecognition`;
- si existe, usa el flujo normal de Web Speech;
- si no existe, instala un fallback limpio;
- no deja el boton como `aria-disabled`;
- no agrega overlays;
- no cambia `body`, `html`, `#app` ni el contenedor principal;
- limpia siempre clases y estados visuales;
- mantiene input habilitado.

Mensaje desktop cuando no hay STT nativo:

`La voz nativa desktop aun no esta activa. Abre Aester en Chrome para usar dictado o activa el proveedor STT local.`

## Desktop Voice Bridge preparado

`desktop_app/main.py` inyecta:

`window.__AESTER_DESKTOP_VOICE_BRIDGE__`

Estado actual:

- `nativeSttAvailable: false`
- `webSpeechExpected: false`
- `physicalMicPermission: "local-origin-only"`

No se implemento STT nativo porque requeriria proveedor adicional o dependencias pesadas. La app no finge transcripcion si no existe.

## Pruebas ejecutadas

- En navegador integrado, Web Speech API no estaba disponible.
- Click en microfono no dejo pantalla gris.
- `body` quedo con:
  - `opacity: 1`
  - `filter: none`
  - `pointer-events: auto`
- Input quedo:
  - `disabled: false`
  - `readOnly: false`
- No quedaron overlays de voz activos.
- Estado final del mic: boton sin `mic-disabled`, sin `listening`, sin `mic-error`.

## Limitacion conocida

El dictado desktop real sigue pendiente de un proveedor STT local. Mientras tanto:

- en Chrome puede usarse Web Speech si el navegador lo soporta;
- en desktop PySide6/QWebEngine se muestra fallback limpio;
- el chat de texto sigue funcionando siempre.
