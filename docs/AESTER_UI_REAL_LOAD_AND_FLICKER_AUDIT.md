# AESTER UI REAL LOAD AND FLICKER AUDIT

Fecha: 2026-07-02

## Resultado

El acceso directo real de escritorio abre `D:\Aester\Aester_Activo\start_aester.ps1`, que lanza `desktop_app\main.py` con Python y carga la UI por QWebEngine desde el dev server Vite `http://127.0.0.1:8001/`.

Los cambios hechos en `src` si llegan a la app real. La marca temporal `UI-AUDIT-20260702-010205` fue servida por Vite y capturada visualmente dentro de la ventana real de Aester abierta desde el `.lnk`.

La causa real comprobada del parpadeo restante no era un build viejo ni una ruta incorrecta: habia doble arranque de Aester Desktop. El iniciador total (`scripts\Iniciar_Aester_Total.ps1`) abre el mismo `Aester.lnk`, y al abrir el acceso directo de nuevo se podia crear otra cadena `start_aester.ps1 -> python.exe desktop_app\main.py -> QtWebEngineProcess.exe`. Dos WebViews iguales compitiendo/solapandose producen el parpadeo percibido y recargas/cierres confusos.

## Acceso directo auditado

Archivo:

`C:\Users\salaz\OneDrive\Desktop\Aester.lnk`

Propiedades:

```text
TargetPath: C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe
Arguments: -ExecutionPolicy Bypass -File "D:\Aester\Aester_Activo\start_aester.ps1"
WorkingDirectory: D:\Aester\Aester_Activo
IconLocation: C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe,0
```

Conclusion: el acceso directo apunta a la ruta activa correcta, no a la carpeta legacy prohibida.

## Proceso real detectado

Cadena real al abrir desde `Aester.lnk`:

```text
powershell.exe -ExecutionPolicy Bypass -File "D:\Aester\Aester_Activo\start_aester.ps1"
python.exe desktop_app\main.py
QtWebEngineProcess.exe --type=renderer ...
```

El backend activo escucha en `9999` con:

```text
node.exe --env-file=.env server/index.js
```

El frontend activo escucha en `8001` con:

```text
node.exe D:\Aester\Aester_Activo\node_modules\vite\bin\vite.js --port 8001 --host
```

## Frontend real cargado

`desktop_app\main.py` usa `QWebEngineView.setUrl(QUrl(frontend_url))`.

Con el dev server disponible, `frontend_url` es:

```text
http://127.0.0.1:8001/
```

El HTML servido por ese puerto incluye:

```html
<script type="module" src="/@vite/client"></script>
<script type="module" src="./src/main.js?..."></script>
```

Conclusion: Desktop carga Vite y `src/main.js`, no `dist/index.html`, mientras el puerto 8001 este disponible.

## Marca temporal controlada

Se agrego temporalmente una marca visual en `src/main.js` solo bajo:

```js
window.__AESTER_DESKTOP_APP__ === true
```

Evidencia:

```text
D:\Aester\Aester_Activo\tmp\real-load-audit\desktop-build-mark-visible.png
D:\Aester\Aester_Activo\tmp\real-load-audit\mark-launch-processes.json
```

Despues de la prueba, la marca fue retirada. Verificacion posterior:

```json
{
  "HasAuditMark": false,
  "HasDesktopClass": true
}
```

## Cache y build

Se encontro cache local de Qt en:

```text
C:\Users\salaz\AppData\Local\Aester\cache\qtpipelinecache-x86_64-little_endian-llp64
```

No se limpio porque la marca temporal demostro que QWebEngine estaba cargando codigo nuevo. El service worker de `public\sw.js` es network-first para recursos no API, por lo que no explica un build viejo mientras Vite responde.

`npm run build` se ejecuto y paso correctamente. Aun asi, para Desktop en esta sesion el build no era el origen cargado; la app real consumia Vite/`src`.

## Causa raiz

La causa raiz comprobada fue doble instancia de Aester Desktop.

Evidencia previa al fix:

- `scripts\Iniciar_Aester_Total.ps1` contiene `Start-AesterDesktop`, que abre `C:\Users\salaz\OneDrive\Desktop\Aester.lnk`.
- Los logs mostraron dos arranques simultaneos:

```text
2026-07-02T00:55:08 Aester desktop launcher starting
2026-07-02T00:55:08 Aester desktop launcher starting
```

- El arbol de procesos llego a mostrar dos cadenas de arranque relacionadas con `start_aester.ps1` y `desktop_app\main.py`.

## Fix aplicado

Archivo modificado:

```text
D:\Aester\Aester_Activo\start_aester.ps1
```

Cambio:

- Se agrego un mutex de sesion `AesterDesktopStartMutex`.
- Si Aester Desktop ya esta abierto o arrancando, el segundo lanzamiento no crea otro `python.exe`.
- El segundo lanzamiento intenta activar la ventana existente llamada `Aester` y sale con codigo `0`.
- No mata procesos.
- No toca voz, emojis, personalidad, Telegram, n8n, memoria, modelos, `/api/chat` ni `safeGenerate`.

## Prueba posterior

Prueba ejecutada:

1. Abrir `C:\Users\salaz\OneDrive\Desktop\Aester.lnk`.
2. Esperar 2 segundos.
3. Abrir el mismo `.lnk` otra vez.
4. Consultar procesos.

Evidencia:

```text
D:\Aester\Aester_Activo\tmp\real-load-audit\single-instance-guard-processes.json
```

Resultado: quedo una sola cadena real de Desktop:

```text
powershell.exe ... start_aester.ps1
python.exe desktop_app\main.py
QtWebEngineProcess.exe --type=renderer ...
QtWebEngineProcess.exe --type=utility ...
```

No aparecio un segundo `python.exe desktop_app\main.py`.

## Rollback

Para revertir el fix, quitar de `start_aester.ps1`:

- La creacion de `AesterDesktopStartMutex`.
- El bloque que sale cuando el mutex ya existe.
- El `ReleaseMutex()` / `Dispose()` final.

No hay cache limpiada que restaurar.
