# Aester Total Auto Starter

## Version actual: Control Center V2

El starter principal ahora abre una sola consola visible con titulo:

```text
AESTER TOTAL CONTROL CENTER
```

Archivo de doble clic:

```bat
D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat
```

El BAT principal ya no usa `ExecutionPolicy Bypass`, `EncodedCommand` ni `WindowStyle Hidden`. La consola central inicia Cloudflare y n8n como procesos hijos controlados con stdout/stderr redirigidos a logs.

## Que hace

`Iniciar_Aester_Total.bat` levanta el ecosistema local de Aester con un doble clic:

1. Verifica que `cloudflared` exista en PATH.
2. Verifica que `npx/node` exista en PATH.
3. Verifica que n8n este disponible con `npx --no-install n8n start --help` para no instalar dependencias pesadas automaticamente.
4. Verifica que el puerto `5678` este libre antes de iniciar un n8n nuevo.
5. Inicia Cloudflare Quick Tunnel hacia `http://localhost:5678`.
6. Captura automaticamente la URL nueva `https://*.trycloudflare.com`.
7. Guarda esa URL en `D:\Aester\Aester_Activo\runtime\cloudflare_url.txt`.
8. Inicia n8n con:
   - `WEBHOOK_URL=<URL_CLOUDFLARE>/`
   - `NODE_OPTIONS=--use-system-ca`
9. Espera a que n8n responda en `http://localhost:5678`.
10. Abre el editor de n8n en el navegador.
11. Abre Aester Desktop.
12. Deja logs claros en `D:\Aester\Aester_Activo\logs\startup`.

No modifica credenciales, workflows, memoria, personalidad, modelos, UI, voz ni `/api/chat`.

## Que se debe ver en pantalla

La consola muestra estados como:

```text
AESTER TOTAL CONTROL CENTER
--------------------------------
[1] Cloudflare: vivo
[2] URL detectada: https://xxxx.trycloudflare.com
[3] n8n: vivo
[4] n8n local: http://localhost:5678 OK
[5] Aester Desktop: abierto desde acceso directo
[6] Workflows esperados:
    - Aester Main Orchestrator: activo
    - Aester Web Search: activo
[7] Telegram/n8n: listo para prueba
```

Tambien muestra ultimas lineas de `startup-summary.log`.

## Como ejecutarlo

Doble clic en:

```bat
D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat
```

Tambien se puede ejecutar desde PowerShell:

```powershell
powershell.exe -NoProfile -File "D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1"
```

## Ventanas que deja abiertas

Starter V2 deja una sola consola visible:

- `AESTER TOTAL CONTROL CENTER`

Desde esa consola se controlan Cloudflare y n8n como procesos hijos. Tambien se abre Aester Desktop y el navegador con `http://localhost:5678`.

Si se cierra el Control Center con `Q` o `Ctrl+C`, intenta cerrar Cloudflare y n8n/node iniciados por ese mismo Control Center. No mata procesos externos que no inicio.

## Por que Cloudflare cambia URL

Cloudflare Quick Tunnel genera una URL temporal nueva cada vez. Eso es normal en el modo sin dominio fijo y sin Named Tunnel. La URL puede verse asi:

```text
https://daughter-signing-powder-reasons.trycloudflare.com
```

Todavia no se esta usando dominio propio, Named Tunnel, Railway ni ngrok.

## Como se captura la URL

El script inicia:

```powershell
cloudflared tunnel --url http://localhost:5678
```

Luego lee el log de Cloudflare durante hasta 60 segundos y busca una URL con este formato:

```text
https://*.trycloudflare.com
```

Cuando la detecta, la guarda en:

```text
D:\Aester\Aester_Activo\runtime\cloudflare_url.txt
```

Despues inicia n8n con `WEBHOOK_URL` apuntando a esa URL y con una barra final.

## Como probar Telegram

1. Ejecuta `Iniciar_Aester_Total.bat`.
2. Espera el mensaje `Aester Total iniciado`.
3. Confirma que n8n abrio en `http://localhost:5678`.
4. En n8n, confirma que esten activos:
   - `Aester Main Orchestrator`
   - `Aester Web Search`
5. En Telegram, envia:

```text
Aester, prueba de inicio automatico.
```

Resultado esperado: Aester responde por Telegram usando el flujo activo.

## Como cerrar todo

Para cerrar la sesion manual:

1. En la consola `AESTER TOTAL CONTROL CENTER`, presiona `Q`.
2. El Control Center intenta cerrar Cloudflare y n8n/node iniciados por esa ejecucion.
3. Cierra Aester Desktop manualmente si quieres.
4. Cierra el navegador si quieres.

El script no mata procesos viejos sin permiso. Si el puerto `5678` esta ocupado al iniciar, avisa y se detiene para evitar iniciar n8n con un `WEBHOOK_URL` incorrecto.

## Logs

Carpeta:

```text
D:\Aester\Aester_Activo\logs\startup
```

Archivos:

- `cloudflare-startup.log`
- `n8n-startup.log`
- `aester-startup.log`
- `startup-summary.log`

No se guardan tokens ni secretos. La URL temporal de Cloudflare si se registra porque es necesaria para diagnostico y no es una credencial.

## Errores comunes

### cloudflared no esta instalado o no esta en PATH

El script muestra:

```text
cloudflared no esta instalado o no esta en PATH.
```

Solucion: instalar Cloudflare Tunnel o agregar `cloudflared.exe` al PATH.

### npx/node no esta instalado o no esta en PATH

El script muestra:

```text
npx/node no esta instalado o no esta en PATH.
```

Solucion: instalar Node.js o revisar PATH.

### n8n no esta disponible sin instalar

El script usa:

```powershell
npx --no-install n8n start
```

Si n8n no esta disponible en la cache/instalacion actual de npx, el script se detiene y no instala paquetes pesados automaticamente.

### Puerto 5678 ocupado

El script muestra:

```text
El puerto 5678 ya esta ocupado. Puede que n8n ya este corriendo.
```

Solucion: cerrar la ventana vieja de n8n y volver a ejecutar. El script no mata procesos automaticamente.

### Cloudflare no entrega URL

El script espera 60 segundos. Si no aparece `https://*.trycloudflare.com`, no inicia n8n.

Solucion: cerrar la ventana de Cloudflare creada, revisar internet/firewall y reintentar.

### n8n no arranca

El script espera a que `http://localhost:5678` responda. Si no responde, revisa:

```text
D:\Aester\Aester_Activo\logs\startup\n8n-startup.log
```

### Database not ready

Si n8n reporta `Database not ready`, el script lo marca como error entendible.

Solucion: espera unos segundos, cierra la ventana de n8n si quedo abierta y vuelve a ejecutar.

### Error de certificado o TLS

El script inicia n8n con:

```text
NODE_OPTIONS=--use-system-ca
```

Eso mitiga errores de certificados del sistema. Si siguen apareciendo, revisar `n8n-startup.log`.

### Aester no se abre

El script intenta en este orden:

1. `C:\Users\salaz\OneDrive\Desktop\Aester.lnk`
2. `D:\Aester\Aester_Activo\start_aester.ps1`
3. `python .\desktop_app\main.py`

Si nada existe, lo reporta en `aester-startup.log` y `startup-summary.log`.

### Workflows no verificables desde API local

El Control Center verifica `Aester Main Orchestrator` y `Aester Web Search` leyendo el log de arranque de n8n. Si no aparecen como activos, no modifica workflows y pide revisar el editor de n8n.

## Si Telegram no responde

1. Confirma que la consola muestre `n8n local: http://localhost:5678 OK`.
2. Confirma que haya URL Cloudflare actual.
3. Confirma que los workflows esperados aparezcan como `activo`.
4. Abre n8n en `http://localhost:5678`.
5. Revisa ejecuciones del workflow `Aester Main Orchestrator`.
6. Revisa `D:\Aester\Aester_Activo\logs\startup\n8n-startup.log`.
7. Vuelve a enviar en Telegram:

```text
Aester, prueba de inicio automatico.
```

## Si Avast marca falso positivo

No desactives Avast completo. No apagues proteccion en tiempo real.

Lee:

```text
D:\Aester\Aester_Activo\docs\AESTER_AVAST_FALSE_POSITIVE.md
D:\Aester\Aester_Activo\docs\AESTER_SECURITY_MANIFEST.md
```

Helper no invasivo:

```powershell
powershell.exe -NoProfile -File "D:\Aester\Aester_Activo\scripts\Mostrar_Rutas_Para_Avast.ps1"
```

Rutas seguras para excepcion puntual:

```text
D:\Aester\Aester_Activo
D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat
D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1
C:\Users\salaz\OneDrive\Desktop\Aester.lnk
```

## Rollback

Para volver al estado anterior, cierra las ventanas abiertas y deja de usar estos archivos:

```text
D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat
D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total.ps1
D:\Aester\Aester_Activo\docs\AESTER_AUTO_STARTER.md
```

Los logs y runtime pueden quedarse como diagnostico:

```text
D:\Aester\Aester_Activo\logs\startup
D:\Aester\Aester_Activo\runtime\cloudflare_url.txt
```

No hubo cambios en workflows, credenciales, memoria, personalidad, modelos, UI, voz ni codigo de chat.

## Archivos creados

- `D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total.ps1`
- `D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1`
- `D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat`
- `D:\Aester\Aester_Activo\Iniciar_Aester_Total_DEBUG.bat`
- `D:\Aester\Aester_Activo\docs\AESTER_AUTO_STARTER.md`
- `D:\Aester\Aester_Activo\docs\AESTER_AVAST_FALSE_POSITIVE.md`
- `D:\Aester\Aester_Activo\docs\AESTER_SECURITY_MANIFEST.md`
- `D:\Aester\Aester_Activo\scripts\Mostrar_Rutas_Para_Avast.ps1`
- `D:\Aester\Aester_Activo\runtime\cloudflare_url.txt` se crea durante la primera ejecucion exitosa.
- `D:\Aester\Aester_Activo\logs\startup\*.log` se crean o actualizan al ejecutar.

## Siguiente fase futura

Cuando este flujo manual sea estable, las mejoras naturales son:

- Servicio de Windows para levantar n8n/Cloudflare con control de vida mas fino.
- Cloudflare Named Tunnel con dominio fijo.
- Despliegue externo tipo Railway si se decide sacar n8n del equipo local.

Por ahora la fase correcta es manual segura: capturar el link temporal automaticamente, usarlo como `WEBHOOK_URL` y levantar todo con un doble clic.
