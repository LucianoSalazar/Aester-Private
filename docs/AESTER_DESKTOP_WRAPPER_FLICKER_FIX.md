# Aester Desktop Wrapper Flicker Fix

Fecha: 2026-07-02

## Resumen

La web de Aester en Vite se verifico sana en `http://127.0.0.1:8001/`. El problema estaba acotado al wrapper Desktop PySide6/QtWebEngine. No se cambio el frontend, CSS visual, avatar/personaje, Vite, `dist`, Telegram, n8n, Finance, Drive, Gmail, voz, emojis, personalidad, memoria, modelos ni `/api/chat`.

## Checkpoint

Checkpoint creado antes de modificar codigo:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-DESKTOP-WRAPPER-FLICKER-FIX-20260702-221446-source.zip`

Tamano observado: 238360688 bytes.

Exclusiones usadas: `node_modules`, `.git`, `dist`, `build`, `cache`, `logs`, `tmp`, `temp`, `__pycache__`, `.venv` y archivos `.log`.

## Versiones Qt/PySide

Version instalada:

- PySide6: `6.11.0`
- Qt: `6.11.0`
- Ubicacion Python: `C:\Python311\Lib\site-packages`

Revision rapida oficial:

- La documentacion oficial de `QWebEnginePage.backgroundColor` indica que el valor por defecto es blanco y que puede ajustarse para coincidir con el contenido web en apps hibridas y prevenir flashes blancos durante la carga: https://doc.qt.io/qt-6/qwebenginepage.html
- La documentacion oficial del ejemplo Simple Browser de Qt for Python tambien menciona flicker relacionado con el momento de mostrar ventanas y render OpenGL: https://doc.qt.io/qtforpython-6/examples/example_webenginewidgets_simplebrowser.html
- Qt 6.11.1 existe como patch release posterior con fixes generales, pero no se actualizo PySide6/Qt porque la instruccion prohibia actualizar sin autorizacion explicita.

No se encontro en la revision rapida un bug documentado especifico de PySide6 6.11.0 que obligue a actualizar para este caso antes de probar el fix quirurgico.

## Multi-monitor y DPI

Windows reporto un solo monitor visible:

- `\\.\DISPLAY1`
- Resolucion logica: `1536x864`
- DPI aplicado: `120` (125%)

No fue posible probar movimiento entre monitores porque el sistema solo expuso un display. QtWebEngine se lanzo con `--device-scale-factor=1.25`, consistente con el DPI detectado.

## Auditoria Desktop

Archivos revisados:

- `D:\Aester\Aester_Activo\desktop_app\main.py`
- `D:\Aester\Aester_Activo\start_aester.ps1`
- `D:\Aester\Aester_Activo\desktop_app\requirements.txt`
- `D:\Aester\Aester_Activo\package.json`
- `D:\Aester\Aester_Activo\vite.config.js`

Hallazgos:

- `QApplication` se crea una sola vez.
- `QWebEngineView` se crea una sola vez en `AesterWindow`.
- `setUrl()` aparece una sola vez.
- No hay `reload()` automatico.
- No hay `QTimer` de refresco de la vista.
- No hay `resizeEvent`, `moveEvent` o loops de repaint en `desktop_app/main.py`.
- No hay `WA_TranslucentBackground`, `setWindowOpacity`, `FramelessWindowHint`, `WindowStaysOnTopHint`, DWM, acrylic, mica, `ctypes` ni `win32gui`.
- No hay `QWebEngineProfile` custom ni limpieza de cache en el wrapper.
- El mutex `AesterDesktopStartMutex` se mantiene en `start_aester.ps1`.
- El acceso directo `C:\Users\salaz\OneDrive\Desktop\Aester.lnk` apunta a `D:\Aester\Aester_Activo\start_aester.ps1`.

## Causa raiz probable

El frontend usa capas visuales transparentes y el `body` aparecio como `rgba(0, 0, 0, 0)` en la verificacion DOM. En QtWebEngine, el fondo por defecto detras del documento es blanco. Esa combinacion puede producir flashes blancos en una app hibrida durante carga, composicion o repintado, aunque la misma web no parpadee en Chrome.

La causa mas probable fue entonces un mismatch entre el fondo por defecto de `QWebEnginePage` y el fondo oscuro real de Aester, no React, CSS ni el avatar.

## Cambio aplicado

Archivo modificado:

- `D:\Aester\Aester_Activo\desktop_app\main.py`

Cambio:

- Se importo `QColor`.
- Se agrego `WEBVIEW_BACKGROUND_COLOR = "#020513"`.
- Se aplico ese color al `QWebEngineView` via `setStyleSheet()`.
- Se aplico el mismo color al `QWebEnginePage` via `page.setBackgroundColor(QColor(...))` antes de `setUrl(QUrl(url))`.

No se aplicaron flags Chromium/GPU porque la prueba de menor riesgo estabilizo el render directo sin sacrificar WebGL/avatar.

## Pruebas realizadas

### Web en navegador

Vite se levanto en `http://127.0.0.1:8001/`.

Resultado:

- HTTP 200.
- HTML contiene Aester y `@vite/client`.
- Verificacion DOM en navegador interno:
  - `title`: `Aester`
  - URL: `http://127.0.0.1:8001/`
  - `bodyClass`: `aester-skin-final aester-drawer-ready aester-ui-ready`
  - avatar presente.
  - input presente.
  - `readyState`: `complete`

### Desktop

Se abrio desde:

`C:\Users\salaz\OneDrive\Desktop\Aester.lnk`

Resultado:

- Proceso real: `powershell.exe` -> `python.exe desktop_app\main.py` -> `QtWebEngineProcess.exe`.
- Backend activo en `http://127.0.0.1:9999/`.
- Frontend activo en `http://127.0.0.1:8001/`.
- Desktop cargo `http://127.0.0.1:8001/`, no `9999` como UI principal.
- Captura directa `PrintWindow` del HWND Desktop mostro:
  - avatar/personaje visible;
  - chat visible;
  - input visible;
  - sin esfera reemplazando al personaje;
  - sin pantalla blanca/negra/gris.

### Estabilidad 2 minutos

Se tomaron 12 muestras directas del HWND de Aester durante 2 minutos con `PrintWindow`, una cada 10 segundos.

Resultado:

- 12/12 muestras exitosas.
- `WhitePct` se mantuvo entre `0` y `0.36`.
- `BlackPct` se mantuvo entre `2.57` y `4.84`.
- No hubo capturas completas blancas, negras o grises.

Una medicion previa con `CopyFromScreen` fue descartada porque capturo Chrome encima de la ventana, no el HWND de Aester.

### Chat, voz y emojis

Se envio `hola Aester` desde Desktop. Aester respondio:

`Buena, querido. Te leo. ¿Que hacemos? 💙`

Esto confirma:

- chat operativo;
- respuesta del backend/modelo operativo;
- emoji renderizado;
- UI estable tras la respuesta;
- input visible despues de responder.

Se intentaron cinco mensajes adicionales por automatizacion de teclado de Windows, pero no quedaron confirmados en la UI; el foco del WebView no acepto esos envios automatizados de forma consistente. Esto se documenta como limitacion de la prueba automatizada, no como regresion visual observada. No se detecto congelamiento ni perdida de avatar despues del intento.

### Telegram/n8n

Regresion pasiva, sin tocar flujos:

- Procesos n8n activos (`npx n8n`, `n8n`, task runner).
- No se modificaron archivos de Telegram/n8n/integraciones.

## Resultado

El wrapper Desktop queda con fondo oscuro estable antes de cargar la pagina. En las pruebas directas del HWND, el flicker blanco desaparecio o al menos bajo claramente: no se observaron pantallazos blancos/negros/grises completos en 2 minutos de muestreo.

El avatar/personaje sigue visible. Desktop sigue cargando Vite en `8001`. No se cambio a `dist`, `9999`, archivo local ni build estatico.

## FASE 5.5 - SIMPLIFICACION AGRESIVA

Fecha: 2026-07-02.

Checkpoint creado antes de empezar esta fase:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-AGGRESSIVE-SIMPLIFICATION-20260702-224113-source.zip`

Tamano observado: 238377944 bytes.

### Implementacion reversible

Para no modificar `src/`, `style.css`, assets ni el Vite fuente, la simplificacion agresiva se implemento en el wrapper Desktop mediante inyeccion opcional de `QWebEngineScript`.

Archivo modificado:

- `D:\Aester\Aester_Activo\desktop_app\main.py`

La simplificacion solo se activa si se lanza Desktop con:

`AESTER_DESKTOP_VISUAL_SIMPLIFICATION=A`

o:

`AESTER_DESKTOP_VISUAL_SIMPLIFICATION=B`

o:

`AESTER_DESKTOP_VISUAL_SIMPLIFICATION=C`

Sin esa variable, Desktop carga el diseno completo normal. Al finalizar la fase, se cerro la instancia simplificada y se relanzo Desktop sin la variable; la captura final confirmo que el avatar/personaje real y el diseno completo volvieron.

### Paso A - Fondo solido

Que se quito temporalmente:

- fondos con imagen;
- gradientes principales;
- blur/backdrop-filter;
- sombras/text-shadow de la superficie simplificada;
- transparencias visuales principales de paneles;
- fondos complejos de contenedores.

Que se mantuvo:

- layout;
- chat;
- input;
- avatar/personaje;
- integraciones;
- carga desde `http://127.0.0.1:8001/`.

Evidencia:

- Log: `Desktop visual simplification step A active`.
- Captura: `D:\Aester\Aester_Activo\tmp\aester-step-a-corrected.png`.
- Muestra quieta de 2 minutos: 12/12 capturas directas del HWND validas.
- Rango observado:
  - `WhitePct`: 0.05 a 0.41
  - `BlackPct`: 1.75 constante
  - sin pantallazo completo blanco/negro/gris.
- Se intento enviar 5 mensajes por automatizacion de teclado. La automatizacion de foco en QtWebEngine no fue perfectamente determinista, pero al menos un mensaje entro y Aester respondio; la UI no perdio avatar ni se rompio.

Resultado del parpadeo:

- En captura directa automatizada, no se observo parpadeo completo.
- Comparado con los pasos B/C, A fue el primer cambio visual fuerte y ya produjo estabilidad en las muestras disponibles.

### Paso B - Sin animaciones

Que se quito temporalmente sobre A:

- animaciones CSS;
- transiciones CSS;
- scroll-behavior suave;
- pulsos/halos/efectos CSS activos;
- `requestAnimationFrame` se redujo a un ritmo lento para bajar animacion JS.

Evidencia:

- Log: `Desktop visual simplification step B active`.
- Captura: `D:\Aester\Aester_Activo\tmp\aester-step-b.png`.
- Muestra quieta de 2 minutos: 12/12 capturas directas del HWND validas.
- Rango observado:
  - `WhitePct`: 0.05 a 0.31
  - `BlackPct`: 1.75 constante
  - sin pantallazo completo blanco/negro/gris.
- Se intento el protocolo de 5 mensajes; la UI continuo estable.

Resultado del parpadeo:

- B no mostro una mejora material sobre A en las mediciones directas.
- No hay evidencia de que las animaciones, por si solas, sean el disparador especifico.

### Paso C - Avatar estatico

Que se quito temporalmente sobre B:

- imagen/personaje del avatar;
- halo/avatar glass;
- visualizador circular;
- contenedores de particulas/Three;
- chips/quote del avatar.

Reemplazo:

- circulo azul estatico sin animacion.

Evidencia:

- Log: `Desktop visual simplification step C active`.
- Captura: `D:\Aester\Aester_Activo\tmp\aester-step-c.png`.
- Muestra quieta de 2 minutos: 12/12 capturas directas del HWND validas.
- Valores observados identicos en las 12 muestras:
  - `Avg`: 93.7
  - `WhitePct`: 0.21
  - `BlackPct`: 1.75
  - `GrayPct`: 5.5
  - sin pantallazo completo blanco/negro/gris.
- Se intento el protocolo de 5 mensajes; la UI continuo estable.

Resultado del parpadeo:

- C fue completamente estable en captura directa, pero no mejoro materialmente sobre A/B porque A y B ya estaban estables en las muestras.
- No hay evidencia de que el avatar/personaje sea el disparador especifico.

### Conclusion de Fase 5.5

Con la evidencia automatizada disponible, el parpadeo completo no aparecio en A, B ni C. La primera simplificacion agresiva, Paso A, fue suficiente para eliminar fondos/gradientes/transparencias complejas de la superficie Desktop y no se observaron pantallazos completos durante 2 minutos.

No se identifico una culpa especifica de animaciones ni del avatar, porque B y C no cambiaron el resultado de forma relevante frente a A.

Conclusion practica:

- Si Luciano observa que el parpadeo desaparece en Paso A, la causa esta en la composicion visual compleja de fondos/superficies transparentes sobre QtWebEngine, no en el avatar.
- Si Luciano observa que incluso Paso C parpadea igual en uso real, entonces queda descartado el diseno/frontend y la causa es 100% wrapper Desktop/QtWebEngine/GPU/driver/composicion Windows.

El Desktop normal fue restaurado al final de la prueba sin la variable `AESTER_DESKTOP_VISUAL_SIMPLIFICATION`; la captura `D:\Aester\Aester_Activo\tmp\aester-normal-after-phase-55.png` confirmo el avatar/personaje real visible nuevamente.

### Rollback de Fase 5.5

Opcion rapida:

- cerrar Desktop simplificado;
- relanzar `D:\Aester\Aester_Activo\start_aester.ps1` sin `AESTER_DESKTOP_VISUAL_SIMPLIFICATION`.

Opcion codigo:

- quitar de `desktop_app/main.py`:
  - `SIMPLIFIED_WEBVIEW_BACKGROUND_COLOR`;
  - `desktop_visual_simplification_step()`;
  - `desktop_visual_simplification_script()`;
  - el bloque que inserta `aester-desktop-visual-simplification`.

Opcion checkpoint:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-AGGRESSIVE-SIMPLIFICATION-20260702-224113-source.zip`

## Rollback

Opcion 1: restaurar desde el checkpoint:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-DESKTOP-WRAPPER-FLICKER-FIX-20260702-221446-source.zip`

Opcion 2: revertir manualmente en `desktop_app/main.py`:

- quitar `QColor` del import de `PySide6.QtGui`;
- quitar `WEBVIEW_BACKGROUND_COLOR = "#020513"`;
- quitar `self.web.setStyleSheet(...)`;
- quitar `page.setBackgroundColor(QColor(...))`.

## Siguientes hipotesis si reaparece

1. Probar flags Chromium controlados antes de `QApplication`: `--disable-gpu-compositing --disable-zero-copy --disable-gpu-rasterization`.
2. Si eso falla, probar `--disable-gpu` y verificar que no rompa WebGL/avatar.
3. Si aparece solo con otros monitores o escalado mixto, repetir la prueba con multi-monitor real y registrar DPI por pantalla.
