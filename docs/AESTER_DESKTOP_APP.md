# Aester Desktop App

Fecha: 2026-06-17
Carpeta oficial: `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`
Checkpoint: `C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Desktop-App-Checkpoint-20260617-231324.zip`

## Objetivo

Aester puede abrirse como aplicacion de escritorio de Windows usando Python + PySide6 + QWebEngineView. La interfaz web existente no se rediseno: el launcher solo abre `http://127.0.0.1:8001/` dentro de una ventana nativa titulada `Aester`.

## Como abrir Aester como app

Doble clic:

```text
start_aester.bat
```

Desde PowerShell:

```powershell
.\start_aester.ps1
```

Directo con Python:

```powershell
python desktop_app\main.py
```

La ventana inicial mide `1280x820`. Presiona `F11` para pantalla completa y `Esc` para salir de pantalla completa.

## Dependencias

Archivo:

```text
desktop_app\requirements.txt
```

Instalacion manual si falta algo:

```powershell
pip install -r desktop_app\requirements.txt
```

Dependencias:

- `PySide6`
- `requests`
- `psutil`

El launcher no instala paquetes automaticamente.

## Validar sin abrir ventana

```powershell
python desktop_app\main.py --check
.\start_aester.ps1 --check
start_aester.bat --check
```

## Que hace desktop_app/main.py

1. Detecta la raiz del proyecto desde la ubicacion de `desktop_app/main.py`.
2. Valida Node, npm, `package.json` y Vite local en `node_modules\.bin`.
3. Revisa si el backend ya responde en `http://127.0.0.1:9999/api/status`.
4. Si el backend no esta corriendo, inicia:

```powershell
npm run server
```

5. Revisa si el frontend ya responde en `8001`, `8002` o `8003`.
6. Si `8001` esta ocupado por Aester, lo reutiliza.
7. Si `8001` esta ocupado por otra cosa, prueba `8002` y luego `8003`.
8. Si no hay frontend, inicia Vite local:

```powershell
node_modules\.bin\vite.cmd --host 127.0.0.1 --port PUERTO --strictPort
```

9. Espera a que el frontend responda antes de abrir la ventana.
10. Abre QWebEngineView apuntando al frontend local.
11. Concede permisos de captura de audio/video al origen local para que el microfono funcione dentro de la app.
12. Al cerrar la ventana, termina los procesos hijos que el launcher inicio.

## Procesos que inicia

Solo si hace falta:

- Backend/API: `npm run server`, que ejecuta `server/index.js`.
- Frontend: Vite local en `127.0.0.1`.

Si ya hay un backend/frontend de Aester corriendo, los reutiliza y no los mata al cerrar. Solo cierra procesos creados por la app de escritorio.

## Logs

Log principal:

```text
data\aester\logs\desktop_app.log
```

Logs de procesos iniciados por el launcher:

```text
data\aester\logs\desktop_backend.out.log
data\aester\logs\desktop_backend.err.log
data\aester\logs\desktop_frontend.out.log
data\aester\logs\desktop_frontend.err.log
```

## Cerrar todo correctamente

Cerrar la ventana de Aester. El launcher ejecuta limpieza de procesos hijos con `psutil` si esta disponible; si no, usa `taskkill` en Windows.

Si abriste servidores manualmente antes de abrir la app, Aester no los mata porque no fueron creados por el launcher.

## Errores comunes

### Falta PySide6

Mensaje:

```text
ERROR: falta PySide6/PySide6-WebEngine.
```

Solucion:

```powershell
pip install -r desktop_app\requirements.txt
```

### Falta Node o npm

Instalar Node.js LTS y volver a abrir Aester.

### Falta Vite local

Mensaje similar a:

```text
No encontre Vite local en node_modules\.bin. Ejecuta: npm install
```

Solucion:

```powershell
npm install
```

### Puerto 9999 ocupado

Si el puerto 9999 responde pero no es Aester, el launcher no lo reemplaza. Cierra el proceso que usa ese puerto o cambia la configuracion.

### Puerto 8001 ocupado

Si es Aester, se reutiliza. Si no, se prueba `8002` y `8003`. No se abren puertos infinitos.

### La voz o el microfono no funcionan

- Confirmar que el selector de voz este en `Voz basica`.
- Clic en `Probar voz`.
- Para microfono, hacer clic en el boton de microfono dentro de la app.
- QWebEngine concede permiso local de audio/video automaticamente para Aester.

## Volver a usar navegador

La app de escritorio no reemplaza el flujo web. Puedes seguir usando:

```powershell
npm run dev
```

Y abrir:

```text
http://localhost:8001
```

## Archivos modificados o creados

- `desktop_app/main.py`
- `desktop_app/requirements.txt`
- `start_aester.bat`
- `start_aester.ps1`
- `docs/AESTER_DESKTOP_APP.md`

No se toco el orbe, colores, layout, paneles, voz, microfono, Ollama, acciones locales ni n8n de la interfaz.

