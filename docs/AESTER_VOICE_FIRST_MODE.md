# Aester Voice-First Mode

Fecha: 2026-06-18

## Objetivo

Permitir una experiencia de voz liviana:

- Aester habla por defecto si la voz esta activa.
- El usuario puede activar modo escucha con doble clic en el microfono.
- El wake word principal es `Hola Aester`.
- Tambien acepta `Hola Esther`, `Oye Aester` y `Aester`.
- La escucha continua queda apagada por defecto para proteger rendimiento.

## Configuracion

```env
AESTER_VOICE_ENABLED=true
AESTER_VOICE_FIRST=true
AESTER_WAKE_WORD_ENABLED=true
AESTER_AUTO_GREETING=true
AESTER_CONTINUOUS_LISTENING=false
AESTER_SILENCE_MODE=false
```

## Como usar

- Clic en microfono: escucha una frase y la envia cuando termina.
- Doble clic en microfono: activa/desactiva modo escucha continua.
- En modo escucha continua, decir `Hola Aester`.
- Aester responde breve: `Te escucho.`
- Despues de despertarlo, decir la instruccion.

## Protecciones de rendimiento

- No se procesan transcripciones parciales.
- No se llama a Ollama por cada palabra.
- Solo se envia texto cuando Web Speech marca resultado final.
- Hay debounce para evitar disparos repetidos.
- Si `AESTER_CONTINUOUS_LISTENING=false`, Aester no mantiene escucha continua al abrir.

## Modo silencio

Formas de silenciar:

- Elegir motor TTS `silent` en la interfaz.
- Configurar `AESTER_SILENCE_MODE=true`.

Cuando silencio esta activo, Aester no habla aunque responda por texto.

## Saludo inicial

Si `AESTER_AUTO_GREETING=true`, Aester dice:

`Hola Luciano, estoy listo. Que hacemos hoy?`

Tiene cooldown de 10 minutos via `localStorage` para no repetirse en recargas.

## Pruebas

1. Abrir Aester.
2. Confirmar que el estado diga `Listo`.
3. Clic en microfono y hablar una frase.
4. Doble clic en microfono.
5. Decir `Hola Aester`.
6. Confirmar `Te escucho.`
7. Decir una instruccion.
8. Activar motor `silent` y verificar que no hable.
