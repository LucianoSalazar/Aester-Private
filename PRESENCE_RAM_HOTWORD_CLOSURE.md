# Cierre de pendientes Presence: RAM y hotword

Fecha de trabajo: 2026-07-14. Alcance local exclusivo: `D:\Aester\Aester_Activo`.

## Fase A — RSS real de Presence

### Qué midió el reporte antiguo

La cifra `11,535–63,766 MB; promedio 32,291 MB` salió de `presence/soak.py`. Ese
runner tomaba `psutil.Process(os.getpid())` y `tree_metrics()` sumaba el RSS del
proceso de prueba y de sus hijos. Se invocaba mediante `aester_presence.py
--soak-test`, pero ese modo sólo construía un `PresenceOrb` offscreen y recorría
estados visuales; no iniciaba el runtime residente completo con hotword/STT.

Por tanto:

- era RSS (working set), no memoria virtual reservada ni RAM del sistema completo;
- podía sumar hijos, aunque el runner normalmente no tenía hijos relevantes;
- no representaba el proceso residente real de Presence;
- `11,535` usaba coma decimal: eran 11.535 MiB, no 11.535 GB. El formato `MB`
  era ambiguo y además no indicaba que la conversión aplicada era `bytes / 2^20`.

### Método corregido

Se añadió `scripts/presence_rss_probe.py`. El probe valida que el comando del PID
contenga exactamente `aester_presence.py` y toma exclusivamente:

```text
psutil.Process(pid).memory_info().rss / (1024 * 1024)
```

No suma hijos, no usa VMS/commit/private bytes y no usa memoria total del sistema.
Cada muestra incluye PID y porcentaje de RAM física. El host reportó 16,064.918
MiB de RAM física (16 GB nominales).

La tarea programada reinició o retiró las dos primeras instancias durante intentos
exploratorios, por lo que esas corridas se descartaron. Para obtener una ventana
continua reproducible, se deshabilitó temporalmente sólo `Aester Presence` y se
ejecutó:

```text
C:\Python311\pythonw.exe D:\Aester\Aester_Activo\aester_presence.py --skip-services --retire-after 930
```

`--skip-services` evitó arrancar o modificar backend/frontend; ambos ya estaban
disponibles. El runtime local de Presence (orb, bandeja, estado, hotword y voz) sí
se inició. No se ejecutó generación sintética ni entrenamiento en paralelo durante
la ventana formal.

### Resultado formal de 15 minutos

Fuente reproducible: `runtime/presence_rss_15m.json`.

| Campo | Resultado |
|---|---:|
| PID fijo | 848 |
| Duración observada | 900.000 s |
| Muestreo | 91 muestras, cada 10 s (incluye t=0 y t=900) |
| RSS mínimo | 512.539 MiB (537.436 MB decimales) |
| RSS máximo | 588.953 MiB (617.562 MB decimales) |
| RSS promedio | **555.142 MiB (582.109 MB decimales)** |
| RSS mediana | 561.641 MiB (588.923 MB decimales) |
| RSS inicial / final | 512.539 / 568.348 MiB |
| Porcentaje promedio aproximado de RAM física | 3.46% |

En Windows, `rss` corresponde al working set residente y puede ser recortado por el
sistema; por eso se informan rango, promedio y mediana, no un único valor sin
contexto. La cifra correcta y representativa de esta corrida es un promedio de
555.142 MiB, no 32.291 MiB ni decenas de GB.

## Fase B — Datos locales para el hotword

### Elección del pipeline

Se evaluaron los dos enfoques indicados:

- [CoreWorxLab/openwakeword-training](https://github.com/CoreWorxLab/openwakeword-training)
  aporta la política adecuada de datos: Kokoro multivoz, 20–50 muestras reales,
  ponderación 3x y negativos claramente diferentes. Su ejecución directa requiere
  Docker/NVIDIA y una descarga aproximada de 17–20 GB; este host no tiene Docker,
  WSL ni GPU NVIDIA (usa Intel Iris Xe).
- [dscripka/openWakeWord](https://github.com/dscripka/openWakeWord) aporta el backbone
  y el contrato ONNX oficiales. Su notebook automático depende de Linux/Piper para
  generar ejemplos, aunque el entrenamiento y la inferencia sí funcionan en CPU.

Por eso se usó un pipeline híbrido 100% local en Windows/CPU: política de datos de
CoreWorxLab, Kokoro ya disponible localmente y backbone/contrato ONNX oficial de
openWakeWord. No se utilizó notebook ni servicio remoto y no se subió audio.

### Corpus sintético Kokoro

`scripts/hotword_generate_kokoro_dataset.py` generó clips PCM16 mono de 2 s a 16 kHz
con semilla `20260714`, nueve velocidades entre 0,72x y 1,28x y partición por voces:

| Partición | Positivos | Negativos | Voces |
|---|---:|---:|---:|
| Train | 1.300 | 1.300 | 13 |
| Test | 100 | 100 | 5 no vistas en train |
| Total | 1.400 | 1.400 | 18 |

Los negativos fueron palabras/frases distintas en inglés y español. Se excluyeron
deliberadamente `Ester`, `Aster`, `Hester` y variantes fonéticamente próximas.
El hash SHA-256 integral del corpus es
`c180bded8743d4bc7329a23f527c60a37e34b7886a300be5b6e2a0a30bc722ea`.

La validación recorrió los 2.800 WAV: todos son mono, PCM16, 16 kHz y 32.000 frames;
el RMS mínimo por partición quedó entre 739,937 y 952,545, por lo que no hubo clips
silenciosos. Las 13 voces de train y las 5 de test tienen solapamiento cero.

### Voz real autorizada

Con autorización explícita se capturaron 40 tomas de “Aester” con variaciones de
tono, velocidad y distancia. Se extrajeron localmente embeddings openWakeWord de
forma `40×16×96` y se verificó el archivo persistido con SHA-256
`3c96bf3966799fbcff06d1960314704143c6b22af4dde9661885db96985574af`.

- 30 muestras se reservan para train y se ponderan 3x;
- 10 se reservan como validación real, sin fuga hacia train;
- los 40 WAV crudos se borraron después de verificar los embeddings;
- quedan **0 WAV reales crudos**.

La evidencia reproducible y sin contenido de voz está en
`runtime/presence_hotword_training_data.json`.

## Fase C — Entrenamiento e integración

### Entrenamiento base de Fase C

Los dos primeros candidatos se rechazaron antes de instalarse definitivamente:

1. el modelo batch inicial daba 100% de falsos positivos en inferencia streaming;
2. añadir silencio/ruido batch redujo el silencio, pero aún dio 99% de falsos
   positivos sobre frases negativas completas.

La causa era una diferencia metodológica: `embed_clips` entrenaba una ventana por
archivo, mientras Presence evalúa una ventana móvil `16×96` cada 80 ms. El modelo
base se reentrenó extrayendo exactamente el buffer streaming de openWakeWord:

- warm-up de 20 frames (1,6 s) antes de aceptar scores;
- dos ventanas positivas al final de cada “Aester”;
- tres ventanas negativas (inicio/medio/final) de cada frase distinta;
- base + dos aumentos de ruido, reverberación, nivel y desplazamiento;
- 1.300 ventanas ambientales de train y 200 de validación;
- 30 embeddings reales ponderados 3x y 10 reales reservados como holdout;
- semilla reproducible `20260714`, DNN oficial de dimensión 128 y early stopping.

El umbral automático de ventanas era 0,16, demasiado permisivo al reproducir clips
completos. Se calibró **0,90** en las cinco voces sintéticas no vistas: a ese umbral
el holdout real batch conserva 9/10 y la validación streaming completa obtuvo:

| Métrica offline streaming | Resultado |
|---|---:|
| Positivos (voces no vistas) | 100/100, recall 100% |
| Negativos hablados | 0/100 falsos positivos |
| Score positivo mínimo | 0,99242890 |
| Score negativo máximo | 0,88832414 |

Esto no sustituye el recall vivo de Fase D; sólo fue la puerta de instalación.
La evidencia completa está en `runtime/presence_hotword_streaming_validation.json`.

### Modelo e integración

En Fase C se instaló `presence/models/aester.onnx` junto a su metadata y los dos
preprocesadores oficiales de openWakeWord. SHA-256 del clasificador:

`27d0c59b86aba365b35006d04c7ab8818704e5701bf7a39ad90d556f33e3f1e2`.
Ese candidato fue reemplazado en Fase D después de medir falsos positivos reales;
el hash y los números finales se informan en esa sección.

`presence/hotword.py` ahora:

- carga openWakeWord como proveedor preferente con rutas locales explícitas;
- toma el umbral desde `aester.training.json`, salvo override de entorno;
- rellena el buffer durante 1,6 s después de inicio/reanudación;
- cambia a `faster-whisper-local` si el modelo falla al cargar o ejecutar;
- conserva Vosk como tercer nivel;
- cancela una captura Faster Whisper activa al entrar en pausa/TTS.

Antes de modificar el archivo se creó el backup puntual
`backups/presence/hotword_closure_20260714_215802/hotword.py.bak`. No fue necesario
tocar `presence/runtime.py`.

El failover forzado procesó 5/5 clips realmente con Faster Whisper local, según su
metadata de transcripción. Su detección sobre esas cinco voces Kokoro inglesas fue
0/5 (`Listo`, `Bester`, `El bíster`, etc.); se documenta sin presentarlo como una
mejora de recall. La evidencia está en
`runtime/presence_hotword_fallback_validation.json`.

## Fase D

### Ajuste con negativos difíciles

La primera medición ambiental del candidato de Fase C falló con 76 activaciones en
300,547 s (910,34/h). No se ocultó ese resultado. Se capturaron localmente 25
activaciones falsas en tres ventanas de minería, se extrajeron 225 tensores
`16×96` (base + dos aumentos, tres ventanas de mayor score), y los WAV temporales
se borraron después de verificar el NPZ. Quedan **0 WAV crudos**. La evidencia sin
audio está en `runtime/presence_hotword_hard_negative_training.json`.

Se probaron pesos 3x, 5x y 10x para los negativos difíciles. El modelo instalado usa
5x porque conservó 9/10 del holdout real de ventanas; 10x bajaba ese holdout a 7/10.
El clasificador final tiene SHA-256
`db6522a7ec36d2b4993cc784d8cd5e6a1140559b027b800ff1a3c22d906d101e`.
Presence usa umbral 0,90, warm-up de 20 frames y confirmación de cuatro ventanas
consecutivas de 80 ms. La validación sintética streaming final obtuvo 99/100
positivos y 0/100 falsos positivos; un positivo no sostuvo cuatro frames y por eso
el campo estricto `passed` queda en `false`.

### Recall real antes y después

Metodología: cinco repeticiones del corpus histórico y diez intentos adicionales de
uso normal, cada uno con 1,8 s de calentamiento y una ventana de 5 s. El usuario dijo
una sola vez “Aester” por intento. No se guardó audio; se conservaron detección,
latencia, score y proveedor.

| Medición | Detectados | Recall |
|---|---:|---:|
| Baseline documentado (Faster Whisper) | 3/5 | 60,0% |
| Modelo final, repetición histórica | 4/5 | 80,0% |
| Modelo final, diez usos normales | 6/10 | 60,0% |
| **Modelo final, total real** | **10/15** | **66,7%** |

El resultado mejora sólo 6,7 puntos porcentuales sobre el baseline y queda 18,3
puntos por debajo del mínimo de 85%. No se declara alcanzado el objetivo de recall.
Las iteraciones menos restrictivas llegaron a 12/15, pero reabrieron cientos de
falsos positivos por hora; se rechazaron. La limitación observada es que el modelo
asigna scores altos y sostenidos tanto a algunos ruidos/habla ambiente como a
“Aester”, de modo que umbral y persistencia intercambian recall por falsos positivos
sin una separación suficiente. Evidencia: `runtime/presence_hotword_recall_after.json`.

### Falsos positivos ambientales

La prueba formal fue una ventana distinta de 300,954 s, con cero wakewords
intencionales, proveedor openWakeWord al inicio y al final, y sin audio persistido.
Resultado: **4 falsos positivos en 5,016 min**, equivalentes a **47,85/h**. Es una
reducción de 94,7% frente a 910,34/h, pero sigue siendo una tasa alta y tampoco se
declara resuelta. Evidencia final: `runtime/presence_hotword_ambient_5m.json`; la
medición fallida inicial se conserva en
`runtime/presence_hotword_ambient_failed_before_hardneg.json`.

### Fallback e `is_speaking`

openWakeWord sigue siendo el proveedor preferente. El failover forzado pasó de
openWakeWord a `faster-whisper-local` y Faster Whisper procesó realmente 5/5 clips
locales; su recall sobre esas voces Kokoro fue 0/5 y se reporta como limitación, no
como éxito de detección. Vosk permanece como tercer nivel.

Los nueve tests focalizados de Fases 4 y 5 pasaron, incluidos
`test_is_speaking_flag_coordinates_tts_and_hotword_guard` y
`test_tts_pause_interrupts_an_active_faster_whisper_capture`. La pausa de TTS sigue
cancelando una captura activa, y openWakeWord reinicia su estado y warm-up al salir
de pausa; no escucha audio residual durante `is_speaking`.

La suite Presence completa quedó en 69/70. El único fallo es preexistente y ajeno a
este alcance: falta el archivo de respaldo n8n que referencia
`runtime/presence_n8n_phase5_repair.json`. No se recreó ni se tocó n8n por la regla
de aislamiento de este trabajo.

## Estado de cierre

La métrica de RAM queda corregida y cerrada. La integración local del modelo, el
fallback y el gate de TTS quedan implementados y verificados. El pendiente de
calidad del hotword **no queda cerrado**: recall real 66,7% y 4 falsos positivos en
300,954 s. Para otra iteración hacen falta más positivos reales diversos y negativos
ambientales representativos, no sólo más ajuste del umbral.
