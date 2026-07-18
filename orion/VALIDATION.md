# Validacion ejecutada — 2026-07-11

## Resultado

- Compilacion de todos los modulos Python: correcta.
- Import como paquete `orion`: correcto.
- Suite aislada: 13/13 pruebas correctas.
- Watcher contra Aester real: 101 ms, objetivo menor a 3.000 ms.
- Inspeccion profunda real: 5.747 ms, sin timeout de modulos.
- Memoria: 22 archivos, 206 registros, cero elementos invalidos; `memory_base` aun no fue inicializada.
- Orion durante inspeccion profunda: aproximadamente 27 MB RAM.
- Procesos relacionados observados: 7, ninguno sobre los umbrales configurados.
- Modelos configurados: disponibles según `/api/brain/models`.
- Router: contrato de ocho modos correcto; se observaron tasas altas de timeout en `fast` y `smart`.
- Logs: se confirmó crecimiento sin rotacion, incluido `desktop_ollama.out.log` sobre 1,4 MB.

## Fallos simulados de forma aislada

- Ollama caido: respuesta HTTP simulada con `online=false`; Orion devuelve estado critico.
- Backend caido: puerto local temporal cerrado; Orion devuelve estado critico.
- Log critico: archivo temporal con `FATAL` y `unhandled exception`; deteccion critica correcta.
- Memoria corrupta: JSON temporal invalido; deteccion correcta y bytes sin modificar.
- Orion desactivado: `start_orion_background()` devuelve `None` y no crea hilo.
- Crash interno: tres excepciones controladas generan reporte y `auto_disabled=true` sin propagacion.
- Reparacion: se crean backup y propuesta, mientras el archivo fuente permanece idéntico.

No se detuvieron Ollama, Aester ni n8n reales porque hay sesiones paralelas activas. Los escenarios destructivos se reemplazaron por equivalentes locales simulados.

## Hallazgos que Orion no debe corregir

- Timeouts acumulados de `fast` y `smart`: posible conflicto con trabajo en curso; solo reportar.
- Logs append-only sin rotacion: requiere una decisión separada; Orion nunca trunca archivos.
- `data/aester/memory_base` ausente: comportamiento diferido esperado, no una falla.

## Integracion pendiente

`desktop_app/main.py` no fue modificado en esta fase. El hook encapsulado `start_orion_background()` ya existe y mantiene un límite de contención tanto al importar como al iniciar Orion.

## Extension n8n validada — 2026-07-15

- Los 13 tests historicos permanecen correctos y la suite ampliada termina 18/18.
- El watcher corre cada 180 segundos. Este intervalo permite alertar tras unos 6 minutos de fallo sostenido sin sondear agresivamente servicios o SQLite.
- Las cinco sondas reales quedaron `ok`: salud n8n, tasa de fallos reciente, metadata/validacion Google, Gateway + Cloudflare y trafico del webhook.
- SQLite se abre en modo de solo lectura y el probe Google no consulta el campo cifrado `data`.
- Tras una accion real de clima, el delta del Gateway fue `accepted=1`, `canonicalAccepted=1`, `rejected=0` y `downstreamErrors=0`; Orion lo clasifico como trafico esperado.
- El watcher completo termino en 879 ms con el modulo `n8n_monitor` en `ok` y cero avisos.
- Las pruebas simuladas demuestran: primer fallo sin aviso, segundo fallo con aviso, supresion durante 30 minutos, repeticion posterior al cooldown y reinicio del contador tras recuperacion.

Esta fase no modifico Presence, hotword, STT ni el arranque de voz.
