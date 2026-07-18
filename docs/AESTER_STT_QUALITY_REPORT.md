# Aester STT Quality Report

Fecha: 2026-06-24

## Estado

El motor STT principal queda configurado como `faster-whisper` con modelo `base`, CPU e `int8`, priorizando confiabilidad de transcripcion en espanol sin depender de streaming parcial.

## Comparacion

Vosk:

- Ventaja: carga liviana y fallback local.
- Limitacion: menor precision en frases naturales y nombres propios.

Faster-whisper:

- Ventaja: mejor reconocimiento en espanol, puntuacion y frases largas.
- Costo: primera carga del modelo puede tardar mas y consumir mas CPU/RAM.

## Decisiones

- `faster-whisper` es el proveedor principal.
- Vosk queda como fallback.
- La transcripcion final no se envia automaticamente al chat.
- El streaming parcial queda desactivado temporalmente; no se envian parciales a Ollama.
- El texto se procesa recien cuando existe una frase final y el usuario decide enviarla.

## Riesgos

- La primera transcripcion puede descargar o cargar modelo segun cache local de faster-whisper.
- En equipos lentos, `base` puede tardar mas que Vosk, pero evita el costo de chunks parciales rotos.
- Si el microfono no entrega audio, el motor vuelve a estado normal y permite seguir escribiendo.

## Pruebas realizadas

- Importacion de `faster_whisper`.
- Estado de `NativeVoiceEngine`.
- Compilacion Python de modulos de voz.
- Chequeo de sintaxis de `chat.js` y rutas de voz.

## Pendiente manual

La calidad real debe validarse hablando una frase corta y una frase larga en la app desktop, porque depende del microfono fisico, permisos de Windows y ruido ambiente.
