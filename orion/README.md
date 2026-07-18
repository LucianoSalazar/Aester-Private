# Orion Core

Orion es un auditor interno deterministico y sin interfaz. No carga modelos, no envia datos de usuario, no modifica Aester y no aplica reparaciones. Consulta servicios locales y realiza un unico GET de salud al quick tunnel de Cloudflare ya configurado; lee archivos acotadamente y escribe sus propios reportes, estados, pruebas y propuestas dentro de `orion/`.

## Archivos

- `orion_config.json`: interruptor, intervalos, timeouts, limites y rutas confirmadas.
- `orion_common.py`: contrato de problemas, HTTP local, lectura acotada, puertos y timeouts.
- `orion_core.py`: CLI, scheduler diario, hilo seguro, contencion y autodesactivacion tras tres fallos.
- `orion_watcher.py`: chequeos livianos concurrentes para el ciclo de 3 minutos.
- `n8n_monitor.py`: cinco sondas para n8n, ejecuciones, Google OAuth, Gateway/Cloudflare y trafico del webhook; nunca lee el campo cifrado de credenciales.
- `orion_inspector.py`: inspeccion profunda o por alcance y mapeo de comandos Orion.
- `orion_reporter.py`: reportes JSON/Markdown y `reports/latest.json`, escritos atomicamente.
- `model_checker.py`: disponibilidad de Ollama/modelos mediante `/api/brain/models`.
- `router_checker.py`: contrato y salud mediante `/api/brain/status` y `/api/brain/test` no ejecutivo.
- `memory_auditor.py`: integridad JSON/JSONL de memoria legacy y siete capas, solo lectura.
- `extension_checker.py`: evidencia pasiva de extensiones y puertos locales.
- `log_analyzer.py`: tamaño y patrones críticos en colas acotadas de logs.
- `performance_monitor.py`: RAM/CPU de Orion y procesos Aester; `psutil` es opcional.
- `config_validator.py`: existencia y legibilidad de archivos críticos.
- `orion_repair.py`: copias inmutables y propuestas `.diff`; nunca aplica cambios.
- `reports/`: reportes históricos, últimos reportes y estado runtime.
- `snapshots/`: copias y propuestas explícitamente solicitadas.
- `tests/`: pruebas aisladas que escriben únicamente en `orion/tests/tmp`.

## Uso manual

Desde `D:\Aester\Aester_Activo`:

```powershell
python .\orion\orion_core.py once
python .\orion\orion_core.py inspect --scope full
python .\orion\orion_core.py inspect --scope memory
python .\orion\orion_core.py inspect --scope n8n
python .\orion\orion_core.py command "Orion, revisa modelos"
python .\orion\orion_core.py command "Orion, revisa n8n y Cloudflare"
python .\orion\orion_core.py watch
python .\orion\orion_core.py simulate-crash
python -m unittest discover -s .\orion\tests -v
```

`once` ejecuta el watcher una vez. `watch` permanece en segundo plano cuando lo inicia Aester. La inspeccion diaria queda registrada en `reports/runtime_state.json` para no repetirse después de reinicios. La politica de avisos n8n usa `reports/n8n_monitor_state.json`: exige dos chequeos malos consecutivos y no repite el mismo aviso antes de 30 minutos mientras el problema persiste.

Para apagar Orion, cambiar `enabled` a `false`. En ese estado `start_orion_background()` devuelve `None` y no crea ningún hilo.

## Seguridad y pruebas de fallos

Las caídas de backend y Ollama se prueban con un servidor HTTP local simulado; no se detienen servicios reales. Los logs críticos y memorias corruptas se generan bajo `tests/tmp`. La prueba de crash llama al límite de contención de Orion y verifica su autodesactivación sin involucrar Aester.

Las sondas n8n abren SQLite con `mode=ro`, consultan solo tipo/fecha de las cuatro credenciales Google y leen de `.env` exclusivamente los dos nombres permitidos: la marca booleana de validacion Google y el secreto necesario para autenticar `/internal/status`. Ningun valor secreto se incorpora a metricas, problemas o reportes.

El hook propuesto para `desktop_app/main.py` no forma parte de esta carpeta y no se aplica sin autorización explícita.
