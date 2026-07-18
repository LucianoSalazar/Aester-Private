# Aester Security Manifest

Fecha de actualizacion: 2026-07-02

## Archivos del starter

```text
D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat
D:\Aester\Aester_Activo\Iniciar_Aester_Total_DEBUG.bat
D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1
D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total.ps1
D:\Aester\Aester_Activo\scripts\Mostrar_Rutas_Para_Avast.ps1
D:\Aester\Aester_Activo\docs\AESTER_AUTO_STARTER.md
D:\Aester\Aester_Activo\docs\AESTER_AVAST_FALSE_POSITIVE.md
D:\Aester\Aester_Activo\docs\AESTER_SECURITY_MANIFEST.md
```

## Hashes SHA256

```text
134881E6E336FF3657559FBEA130FA0425D3498CE4BC895074A88620B2E13F78  D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat
A6142DAFCB6925C0A2C234CBAB3F7C2940576802DE0DE88B6ECDAD697AA65DF6  D:\Aester\Aester_Activo\Iniciar_Aester_Total_DEBUG.bat
AC9444166575D213A7432BD946618C16C58BE167F4F5AB658D1CE9AD4947835C  D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1
CB2D1408A0B28A7A15C8DA7BB910D99847A506696D86F3096A612A51161F16D8  D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total.ps1
2C54610E942B5A76A25D76EC969ADD1C8770785B4A01E4DF8A3351E87E1DCEF7  D:\Aester\Aester_Activo\scripts\Mostrar_Rutas_Para_Avast.ps1
```

Nota: si se editan estos archivos, los hashes cambian. Vuelve a ejecutar `Mostrar_Rutas_Para_Avast.ps1` para ver hashes actuales.

## Procesos que abre Starter V2

```text
powershell.exe   Control Center visible
cloudflared.exe  Cloudflare Quick Tunnel hacia http://localhost:5678
node.exe         n8n ejecutado por npx
npx.cmd          lanzador local de n8n
Aester Desktop   abierto desde C:\Users\salaz\OneDrive\Desktop\Aester.lnk
```

## Rutas de binarios detectadas

```text
C:\Program Files (x86)\cloudflared\cloudflared.exe
C:\Program Files\nodejs\node.exe
C:\Program Files\nodejs\npx.cmd
```

## Puertos usados

```text
5678  n8n editor/webhooks
5679  task broker interno de n8n, si n8n lo abre
9999  backend local de Aester, si esta activo
```

## Variables de entorno que define para n8n

```text
WEBHOOK_URL=<URL_CLOUDFLARE>/
NODE_OPTIONS=--use-system-ca
```

No se imprimen tokens ni credenciales.

## Por que Avast puede marcar falso positivo

Avast puede marcar falso positivo por la combinacion de:

- PowerShell coordinando procesos.
- `node.exe` ejecutando n8n.
- Cloudflare creando un tunel hacia una URL temporal.
- Conexion local-remota para webhooks.
- Archivos runtime/logs cambiando en cada inicio.

La V2 no oculta procesos ni desactiva seguridad. Todo queda visible en la consola y documentado en logs.

## Logs esperados

```text
D:\Aester\Aester_Activo\logs\startup\cloudflare-startup.log
D:\Aester\Aester_Activo\logs\startup\n8n-startup.log
D:\Aester\Aester_Activo\logs\startup\aester-startup.log
D:\Aester\Aester_Activo\logs\startup\startup-summary.log
```
