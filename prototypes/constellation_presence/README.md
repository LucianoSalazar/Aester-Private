# Aester Constellation Presence

Prototipo visual aislado de la nueva presencia persistente de Aester. Renderiza una
constelación asimétrica con Qt nativo (`QWidget` + `QPainter`); no levanta ni importa
backend, frontend, audio, hotword, watchdog, system tray o `QWebEngineView`.

## Ejecutar

Desde esta carpeta:

```powershell
python main.py
```

El laboratorio permite forzar los 15 estados, variar la amplitud simulada, cambiar el
modo de rendimiento y mostrar la compañera flotante. En la compañera:

- clic simple emite activación;
- doble clic entra a Escuchando;
- arrastrar reposiciona y dos colocaciones cercanas enseñan una zona preferida;
- clic derecho abre solo Silenciar, Dormir y Ajustes.

## Estados

`reposo`, `atencion`, `activacion`, `escuchando`, `comprendiendo`, `pensando`,
`hablando`, `ejecutando`, `exito`, `error`, `confusion`, `silenciada`, `dormida`,
`retirada` y `emergencia`.

## Validar y generar evidencia

```powershell
$env:QT_QPA_PLATFORM='offscreen'
python -m unittest discover -s tests -v
python tools/capture_states.py
python tools/capture_sizes.py
python tools/benchmark.py --seconds 20 --scenario presence --mode equilibrado
```

Las salidas quedan en `artifacts/`: un PNG y un GIF por estado, una hoja de contacto,
un manifiesto con hashes y el informe de CPU/RAM. `DECISIONS.md` registra las
decisiones técnicas y los límites de integración.

## Aislamiento y rollback

`_baseline/<timestamp>/orb_widget.py` conserva la copia SHA-256 del widget actual
tomada antes de comenzar. Este prototipo no reemplaza ni importa ese archivo. La rama
de entrega es `codex/constellation-presence-prototype`; se construyó sin cambiar la
rama activa del repositorio compartido.
