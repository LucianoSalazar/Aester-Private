# Auditoría semántica — Fase 0

Fecha: 2026-07-14. Alcance: `D:\Aester\Aester_Activo`. El respaldo limpio de OneDrive no fue modificado.

## Identidad confirmada antes de corregir

- PID observado: `26652`.
- Ejecutable: `C:\Python311\pythonw.exe`.
- Comando: `"C:\Python311\pythonw.exe" "D:\Aester\Aester_Activo\aester_presence.py"`.
- Directorio de trabajo confirmado con `psutil`: `D:\Aester\Aester_Activo`.
- Rama/commit cargado al iniciar: `codex/aester-n8n-tool-routing`, `d9c56ec50e7fdfdd15ff17d2a8d837adc4281e4b`.
- SHA-256 del entrypoint observado: `726c8906e7d7a3dcc28fd9078eab80008b53da1a7154b9b442253f2372df7ee5`.
- El proceso inició después de ese commit y los archivos de Presence estaban limpios contra Git.

La tarea `Aester Presence` ejecuta el mismo `pythonw.exe`, el mismo entrypoint absoluto y usa el mismo directorio de trabajo. Corre como `salaz`, sin elevación, al iniciar sesión. No se encontró ninguna variable de entorno persistente que reemplace Presence/STT/TTS/hotword; el archivo `.env` del backend no se carga dentro del proceso Python de Presence.

Se añadió un manifiesto de arranque no sensible en `runtime/presence_runtime_manifest.json`. Después del reinicio controlado enumera desde `sys.modules` los módulos locales realmente cargados y sus hashes, además de PID, commit, configuración efectiva de voz y hotword. Esto evita inferir imports solo por inspección estática.

## Ruta efectiva

- Hotword: Vosk local restringido a `ester`, umbral `0.995`; no usa STT libre durante espera.
- STT de comando: Faster Whisper `base`, CPU/int8, idioma español, beam efectivo de Presence `1`.
- Endpoint de Presence: `POST http://127.0.0.1:9999/api/chat`.
- Endpoint de la UI: el mismo `POST /api/chat`.
- Núcleo de ambos: `handleAesterChat`.
- Modelo conversacional por defecto del backend: `qwen2.5:1.5b` vía Ollama local.
- TTS efectivo de Presence: `pyttsx3`/SAPI local, por la sobreescritura específica `AESTER_PRESENCE_TTS_PROVIDER`.
- Micrófono: PyAudio disponible; el dispositivo predeterminado de Windows aparece como índice 0 y el grupo Intel Smart Sound también está disponible.

## Premisas descartadas o corregidas

1. No está corriendo el supuesto `aester.onnx` sin entrenar: el proveedor activo registrado es `vosk-keyword` y `custom_model_available=false`.
2. Presence no usa un endpoint reducido ni un registro paralelo: envía al endpoint canónico de chat y el backend ejecuta el registro central.
3. No existe evidencia de un `.bak` importado. Python no importa esos sufijos por resolución normal; el manifiesto de `sys.modules` lo verifica de forma explícita tras el reinicio.
4. El 3/5 antiguo no describe el runtime actual. Existe 3/3 positivo y 3/3 negativo sintético con Vosk, pero aún no equivale al criterio de 90% con voz real.

## Baseline funcional real ya observado (no repetido)

Entre 20:18 y 20:29 hubo cuatro activaciones reales por hotword. Tres completaron STT → backend → TTS y una terminó honestamente como `no voice detected`. Los primeros textos transcritos fueron conversacionales o degradados (`Hola, ¿estre más escuchas?`, `¿Cómo es Spotify?`, `Déjame.`), por lo que no ejecutaron una acción. Un intento posterior transcribió `aester abre spotify`, llegó a `open_spotify_search` y el registro central informó ejecución.

Ese último caso expuso una causa real nueva: el handler consideraba suficiente que Windows aceptara el URI `spotify:`; no verificaba que Spotify quedara abierto. Inmediatamente después no había proceso Spotify. Por tanto, la respuesta `Listo, abrí Spotify` no estaba sustentada por un resultado observable. Esta falsedad de verificación pasa a ser el primer defecto funcional a corregir.

## Estado de Fase 0

Identidad y ruta canónica: confirmadas. Tras el reinicio, PID `32108` cargó el commit `a017534`, enumeró los módulos desde `sys.modules` y reportó `loaded_backup_module_count=0`. Runtime desactualizado/duplicado e imports `.bak`: descartados. Hotword real ≥90% y STT real ≥90%: todavía no demostrados. Verificación real de apertura: falló en el baseline.
