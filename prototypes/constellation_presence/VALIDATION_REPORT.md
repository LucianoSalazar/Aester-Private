# Reporte de validación

## Aislamiento

- Widget productivo localizado: `presence/orb_widget.py`, `PresenceOrb(QWidget)`,
  `paintEvent()` con `QPainter`.
- SHA-256 antes y después: `D0401D4C044824CF483151A8CA1F3376D8BD48B9D9DCDBB0E70A5837DFE97F7C`.
- `presence/orb_widget.py` y `aester_presence.py` permanecen sin cambios locales.
- `presence/hotword.py`, modelos y otros módulos ya tenían cambios de otra sesión; no
  fueron abiertos para escritura, añadidos al índice ni incluidos en los commits.
- No se importan backend, frontend, hotword, audio, watchdog, tray o puertos.

## Pruebas automatizadas

Comando:

```powershell
$env:QT_QPA_PLATFORM='offscreen'
python -m unittest discover -s tests -v
```

Resultado: **9/9 OK**. Cobertura funcional: paleta oficial exacta, enumeración de 15
estados, color dominante, geometrías de estado, perfiles de rendimiento, movimiento
reducido, render central, render compañera/bandeja y planificación de zonas seguras.

## Evidencia visual

- 15 PNG de 640×420.
- 15 GIF animados de 640×420, 20 frames cada uno.
- `artifacts/contact-sheet.png` para comparación de los 15 estados.
- `artifacts/size-matrix.png` para Central/Compañera/Bandeja en Reposo, Escuchando,
  Pensando y Dormida.
- `artifacts/capture-manifest.json` contiene hashes SHA-256 individuales.

Se realizó QA visual después de generar las capturas. Se corrigió la ausencia de fuentes
en Qt offscreen y se regeneró la evidencia; también se redujo la densidad adaptativa a
96/24 px tras revisar la primera matriz de escala.

## Git concurrente

La rama `codex/constellation-presence-prototype` se actualizó con un índice aislado sin
cambiar `HEAD`; la rama compartida activa siguió siendo `codex/aester-n8n-tool-routing`.
Así los commits del prototipo contienen únicamente esta carpeta y no interfieren con
el trabajo paralelo.
