# AESTER_UI_FLICKER_ONLY_FIX

Fecha: 2026-07-02
Ruta activa: `D:\Aester\Aester_Activo`

## 1. Checkpoint creado

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-UI-FLICKER-ONLY-FIX-20260702-003729-source.zip`

Tamano aproximado: 227.95 MB.

Exclusiones usadas: `node_modules`, `.git`, `dist`, `build`, `cache`, `tmp`, `temp`, `__pycache__`, `.venv`, `*.log`.

## 2. Causa raiz encontrada

La auditoria runtime descarto remounts y recargas completas:

- El overlay global solo cambio durante el arranque normal.
- `#aester-avatar-presence` no tuvo mutaciones de hijos durante la prueba.
- El transform del halo se mantuvo estable.
- El chat no cambio de posicion ni altura.

La causa probable real del parpadeo fuerte en Aester Desktop era composicion GPU costosa de QWebEngine por `backdrop-filter` / `-webkit-backdrop-filter` en paneles grandes de vidrio mientras la UI mantiene animaciones y canvas activos.

En Chrome headless el problema no aparece como pantallazo, pero la instrumentacion mostro que antes del fix habia elementos grandes con `backdrop-filter` activo (`maxBackdropFiltered: 3`). En QWebEngine ese tipo de blur dinamico suele disparar recomposicion de la escena y puede verse como flicker fuerte sin que exista un remount del DOM.

## 3. Que provocaba el parpadeo

No era:

- Un remount del orbe.
- Una recarga de WebView.
- Un overlay que reaparecia.
- Un salto de layout del chat.
- Un reinicio de canvas por mensaje.

Si era:

- Blur vivo de fondo sobre paneles principales en desktop WebView.
- Recalculo/recomposicion visual mientras se actualizan chat, estado, avatar y canvas.

## 4. Fix aplicado

Se agrego una marca solo para el contenedor desktop:

- `src\main.js`: si `window.__AESTER_DESKTOP_APP__ === true`, se agrega `body.aester-desktop-webview`.

Se agrego un override CSS acotado:

- `src\ui\theme\theme.css`: bajo `body.aester-desktop-webview`, se desactiva `backdrop-filter` y `-webkit-backdrop-filter` en paneles de vidrio grandes.

El fix conserva:

- Layout.
- Colores base.
- Bordes.
- Sombras.
- Orbe/avatar.
- Chat.
- Input.
- Animaciones del avatar.

## 5. Que NO se toco

- Voz / TTS.
- Emojis.
- Personalidad.
- Telegram.
- n8n.
- Web Search.
- Memoria.
- Modelos.
- `/api/chat`.
- `safeGenerate`.
- Workflows.
- Credenciales.
- Backend.

## 6. Pruebas realizadas

### Checks tecnicos

- `node --check src\main.js`: OK.
- `npm run build`: OK.
- `python .\desktop_app\main.py --check`: OK.

### Endpoints basicos

- `GET /api/status`: OK.
- `POST /api/chat`: OK.
- `GET /api/voice/status`: OK, `desktopNativeVoice: true`.
- `GET /api/memory/status`: OK.
- `GET /api/actions/status`: OK.

### Verificacion visual objetiva

Script temporal:

`D:\Aester\Aester_Activo\tmp\flicker-only-audit-cdp.mjs`

Evidencia:

- `D:\Aester\Aester_Activo\tmp\flicker-only-audit\audit-report.json`
- `D:\Aester\Aester_Activo\tmp\flicker-only-audit\audit-start.png`
- `D:\Aester\Aester_Activo\tmp\flicker-only-audit\audit-end.png`

Resultado post-fix:

- Duracion: 123850 ms.
- Muestras: 225.
- Mensajes enviados: 5.
- Overlay visible despues del arranque: 0 muestras.
- Transform del halo: unico y estable.
- Salto maximo del halo: 0 px.
- Salto maximo top del chat: 0 px.
- Salto maximo altura del chat: 0 px.
- Elementos con `backdrop-filter` en modo desktop: 0.
- Mutaciones de hijos del avatar: 0.

Comparacion clave:

- Antes: `maxBackdropFiltered: 3`.
- Despues: `maxBackdropFiltered: 0`.

## 7. Resultado

La UI mantiene el mismo diseno y elimina la causa de recomposicion pesada que podia provocar parpadeo fuerte en Aester Desktop. El orbe no se remonta, el chat no salta y el input permanece estable durante la prueba de 2 minutos con mensajes.

## 8. Riesgos pendientes

- La prueba automatizada usa Chrome/CDP para instrumentar; el bug reportado ocurre en Desktop/QWebEngine. El fix esta dirigido especificamente a QWebEngine mediante la clase `aester-desktop-webview`.
- Telegram no se probo end-to-end desde un cliente externo en esta sesion, pero no se modifico ninguna pieza de Telegram/n8n y `/api/chat` sigue funcionando.

## 9. Rollback

Rollback completo:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-UI-FLICKER-ONLY-FIX-20260702-003729-source.zip`

Rollback selectivo:

- Quitar el bloque `if (window.__AESTER_DESKTOP_APP__ === true) ...` de `src\main.js`.
- Quitar el bloque `Desktop WebView stability` de `src\ui\theme\theme.css`.
