# Auditoría semántica — Fase 2 (escucha y STT)

## Baseline controlado

Corpus sintético local de 21 frases generado con SAPI y eliminado al terminar:

- Primera etapa Vosk sola: 10/10 positivos detectados, pero `este archivo` fue confundido con `ester` (1 falso candidato en 11 negativos).
- El detector seguía descartando la cola semántica de una frase sin pausa aunque detectara el hotword.
- Faster Whisper `base`, CPU/int8, beam 1, distinguió `Este archivo` de `Aester` y entregó confianza e idioma por turno.

## Corrección mínima

- El audio candidato de Vosk se conserva solo en memoria, con tope de seis segundos, y se consume una vez como pre-roll del STT de comando.
- El pre-roll nunca se escribe a disco.
- Si la segunda etapa STT no confirma un prefijo `Aester/Ester/Esther/Aster`, el texto no llega al backend.
- Se normalizan también dos uniones observadas del STT en frase sin pausa: `Estelabre` y `Asterable`.
- El backend recibe el comando sin la invocación inicial, evitando que `Aester` termine como parámetro de búsqueda.

## Resultado posterior

- Recall sintético hotword de dos etapas: 10/10 (`100%`).
- Falsas aceptaciones sintéticas: 0/11 (`0%`).
- STT semánticamente equivalente: 9/10 (`90%`); el fallo restante fue `Aester abre Chrome` → `Aester abrecromb`.
- Suite Python: 62/62.
- Audio personal persistido: 0. Audio sintético persistido: 0.

Estas cifras satisfacen el umbral del corpus controlado, pero no sustituyen la validación manual de 15–25 frases con la voz del usuario, que permanece para la Fase 7.
