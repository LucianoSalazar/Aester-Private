# Aester y Avast: falso positivo seguro

## Objetivo

Este documento explica como reducir falsos positivos de Avast sin desactivar el antivirus completo, sin apagar proteccion en tiempo real y sin ejecutar comandos agresivos.

Aester usa automatizacion local, Node/n8n y Cloudflare Quick Tunnel. Es normal que un antivirus sea sensible a esta combinacion, aunque el starter no descargue codigo remoto, no oculte ventanas y no toque credenciales.

## Que cambio en Starter V2

La V2 evita patrones que pueden verse sospechosos:

- No usa `WindowStyle Hidden`.
- No usa `EncodedCommand`.
- No usa `ExecutionPolicy Bypass` en el BAT principal.
- No borra logs.
- No descarga archivos.
- No modifica Avast por codigo.
- No ejecuta como administrador.
- Usa nombres claros y rutas explicitas.
- Mantiene una sola consola visible: `AESTER TOTAL CONTROL CENTER`.

Cloudflare y n8n se ejecutan como procesos hijos controlados con stdout/stderr redirigidos a logs visibles.

## Rutas recomendadas para excepcion

Agregar solo rutas puntuales. No agregar todo `C:\` ni todo `D:\`.

Rutas principales:

```text
D:\Aester\Aester_Activo
D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat
D:\Aester\Aester_Activo\Iniciar_Aester_Total_DEBUG.bat
D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1
C:\Users\salaz\OneDrive\Desktop\Aester.lnk
```

Binarios esperados:

```text
C:\Program Files (x86)\cloudflared\cloudflared.exe
C:\Program Files\nodejs\node.exe
C:\Program Files\nodejs\npx.cmd
```

Agrega binarios de Node/Cloudflare solo si Avast los vuelve a marcar despues de agregar la carpeta de Aester.

## Como agregar excepcion manual en Avast

1. Abre Avast.
2. Entra en `Menu`.
3. Abre `Configuracion`.
4. Entra en `General`.
5. Abre `Excepciones`.
6. Elige `Agregar excepcion`.
7. Agrega primero:

```text
D:\Aester\Aester_Activo
```

8. Si Avast sigue preguntando por archivos especificos, agrega las rutas puntuales listadas arriba.
9. No desactives proteccion en tiempo real.
10. No agregues excepcion a unidades completas.

## Helper no invasivo

Puedes ejecutar:

```powershell
powershell.exe -NoProfile -File "D:\Aester\Aester_Activo\scripts\Mostrar_Rutas_Para_Avast.ps1"
```

Ese helper solo muestra rutas, hashes y procesos esperados. No modifica Avast.

## Por que puede aparecer falso positivo

Avast puede sospechar por:

- PowerShell iniciando procesos.
- `node.exe` ejecutando n8n.
- Cloudflare creando un tunel local-remoto.
- Escritura de logs/runtime.
- Automatizacion que abre un acceso directo.

En esta V2 esos comportamientos quedan visibles, documentados y sin ocultamiento.

## Que no hacer

- No desactivar Avast completo.
- No apagar proteccion en tiempo real.
- No ejecutar scripts de terceros para "limpiar" Avast.
- No agregar `C:\` completo como excepcion.
- No agregar `D:\` completo como excepcion.
- No borrar logs de seguridad.
- No ejecutar el starter como administrador salvo que una causa concreta lo exija.

## Verificacion

Antes de agregar excepciones amplias, verifica:

```text
D:\Aester\Aester_Activo\docs\AESTER_SECURITY_MANIFEST.md
```

Ese manifiesto lista archivos, hashes, procesos y puertos esperados.
