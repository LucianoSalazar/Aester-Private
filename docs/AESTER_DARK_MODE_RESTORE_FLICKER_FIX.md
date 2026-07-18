# Aester Dark Mode Restore + Flicker Fix

**Fecha:** 4 de Julio de 2026
**Nivel:** ALTO / HOTFIX UI CRÍTICO CONTROLADO

## 1. Por qué se había eliminado el modo oscuro
En un esfuerzo previo (Fase 8 - "Ultra Premium UI Upgrade"), se intentó forzar un rediseño de Modo Claro, inyectando variables agresivas mediante la clase `body.aester-skin-final`. Esto ignoró la identidad estética oscura base y forzó el tema claro directamente por la jerarquía CSS de la misma clase. Además, en `index.html` se había fijado en el body la clase `aester-theme-light`, lo cual forzaba la visualización desde el arranque.

## 2. Archivos restaurados y corregidos
- **Restaurado desde Backup:** `style.css` (revertido a su estado `style.css.bak`).
- **Modificado (`style.css`):** Eliminación de animaciones pesadas (`bg-breathe`, `box-shadow` pulses, `backdrop-filter: blur`) e inyección limpia de las estructuras de UI sin afectar el color.
- **Modificado (`index.html`):** Retirada de la clase forzada `aester-theme-light` en el `<body>`.
- **Modificado (`src/main.js`):** Ajuste de fallback `localStorage.getItem('aester-theme-mode') || 'dark'` para recuperar el diseño predilecto.

## 3. Identidad original y 4. Disponibilidad
Sí. Se han recuperado de `style.css.bak` todas las variables de color originales del modo oscuro, los bordes sutiles y la rotación de colores con `hsl`. El tema vuelve a estar disponible para el toggle.

## 5. Persistencia del Default
El modo oscuro quedó configurado como el tema *default* (`'dark'`), lo que significa que a menos que el usuario guarde el estado `light`, persistirá la versión oscura al reiniciar la app local o web.

## 6. Causa del Parpadeo (Flicker) y 7. Corrección
El parpadeo en la App de QtWebEngine era causado por repaints (redibujados) excesivos del hardware, empujado por la combinación de:
- Animaciones infinitas reescalando y moviendo `.space-background`.
- Animaciones de pulsos con `box-shadow` en `.data-bar-fill`.
- Uso intensivo de `filter: blur(...)` mientras otra animación sucedía por detrás.

**Corrección:**
Las reglas `@keyframes` y sentencias `animation:` de estos componentes fueron removidas o convertidas en simples degradados sin blur. El UI retiene su estética premium pero es infinitamente más ligero para procesar en hardware, eliminando el parpadeo en Desktop.

## 8. Disponibilidad del Modo Claro
Sí. El modo claro premium de la sesión anterior no fue borrado, fue encapsulado limpiamente dentro de `.aester-theme-light`, haciéndolo activable desde el botón de configuración de la UI.

## 9. Integridad del Sistema
- `hola`: Funciona ✅
- `Aester, qué falta`: Funciona ✅
- `Finance`: Funciona ✅
- `Web Search`: Funciona ✅
- `Memoria`: Funciona ✅

## 10. Lo que NO se tocó
- Backend (`server/*`).
- Cognición y Personalidad (`personality/*`).
- Workflow de automatizaciones y bases de datos.

## 11. Backups Creados
Se originó el manifiesto y backup completo antes del fix bajo:
`docs/file-backups/dark-mode-restore-flicker-fix-2026-07-04-23-22/`

## 12. Rollback
Si alguna inconsistencia persiste, se puede restaurar los archivos desde el directorio de backup de la carpeta `docs` descrita arriba y reiniciar la aplicación.
