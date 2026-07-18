# Aester Personality Deep Human Conversation Hotfix

**Fecha:** 4 de Julio de 2026
**Nivel:** ALTO / HOTFIX DE PERSONALIDAD CONTROLADO

## Objetivo Cumplido
Se ha mejorado profundamente la personalidad conversacional de Aester, logrando que sea un asistente cercano y cálido que acompañe emociones, mantenga la conversación viva sin atajos, y pueda debatir e hilar ideas de política sin evasivas genéricas.

## Diagnóstico y Causa
El problema radicaba en que `core.js` interceptaba la intención `emotional_support` mediante la función `localCloseToneReply`. Esta función devolvía respuestas predefinidas estáticas (ej. "Respira un poquito y lo bajamos a tierra...") saltándose el flujo cognitivo y el modelo LLM. Esto impedía que Aester tuviese una conversación fluida y empática en múltiples turnos.

## Cambios Implementados (Fases)

1. **Cortafuegos Emocional Removido (`core.js`)**:
   - Se eliminó la intercepción predefinida para `emotional_support` (dejando solo las reglas estrictas de contención para fallos técnicos críticos de la propia aplicación). Ahora los mensajes emocionales fluyen hacia el cerebro LLM.
2. **Nuevos Modos Cognitivos y Reglas (`aester-personality.js` & `personality-rules.js`)**:
   - Se implementó la nueva regla: *“En caso de emocion o tristeza: primero contener emocionalmente, validar, hacer una pregunta para entender mejor (ej: ¿Qué pasó?), y RECIÉN después ofrecer sugerencias o pasos.”*
   - Se crearon los modos `emotional_support` y `political_debate`.
   - Se ampliaron las `AVOID_PHRASES` para impedir que el modelo LLM utilice clichés como *"Como modelo de lenguaje"*, *"Desde una perspectiva neutral"*, o *"Es importante señalar"*.
3. **Prompt Cognitivo Reforzado (`cognitive-adapter.js`)**:
   - Se inyectó una instrucción crítica (`CRITICAL PERSONALITY RULE`) en el System Prompt para forzar al LLM a comportarse de forma natural, no disculparse por ser una IA, y mantener la conversación abierta.
4. **Enrutamiento de Intenciones (`intent_router.js`)**:
   - Se refinó la detección emocional.
   - Se añadieron múltiples palabras clave (política, gobierno, derecha, izquierda, etc.) que disparan automáticamente el modo `political_debate`.

## Verificación Local (Puerto 9999)

Todas las pruebas en local con el LLM base (`qwen2.5:1.5b`) han sido exitosas:

- `me siento triste`: Responde acompañando y preguntando qué pasa, sin frases robóticas. ✅
- `siento que no encajo`: Acompaña con una pregunta abierta. ✅
- `quiero debatir sobre la derecha y seguridad`: Inicia debate pidiendo por dónde comenzar. ✅
- `que opinas del gobierno`: Proporciona desglose analítico. ✅

### Auditoría de Regresión Superada

Las integraciones y funcionalidades anteriores no se vieron afectadas:
- Modo ultra-rápido ("responde solo con listo") ✅
- Ejecución de Web Search ("busca noticias de Chile hoy") ✅
- Ejecución de Finance ("Aester, abre Finance") ✅
- Visor de estado cognitivo ("Aester, qué falta") ✅

## Áreas Protegidas (No tocadas)
Tal como se solicitó, no se modificaron:
- UI / CSS / Vite / `desktop_app`
- n8n / flujos
- Base de datos local/remota
- Configuración de tokens y credenciales
- Modelos locales

## Notas Finales
Se ha generado un backup en `docs/file-backups/aester-personality-deep-human-hotfix-2026-07-04-23-08` previo a los cambios para seguridad y posible rollback. El comportamiento de Aester ahora se sentirá considerablemente más fluido y menos transaccional en temas sensibles o intelectuales.
