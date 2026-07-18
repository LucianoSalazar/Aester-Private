# Reporte de validación — Fase 3

Fecha: 2026-07-15

## Resultado

Fase 3 aprobada. El router clasificó correctamente 12/12 ejemplos, el contrato Pydantic corrigió un plan al segundo intento, la tarea segura se ejecutó de punta a punta y el permiso destructivo se bloqueó sin invocar su handler.

## Clasificación

| # | Entrada abreviada | Esperado | Resultado | Latencia ms |
|---:|---|---|---|---:|
| 1 | Hola Aester, ¿cómo estás? | chat | chat | 0,866 |
| 2 | Gracias, eso era todo | chat | chat | 0,302 |
| 3 | Estoy cansado y necesito hablar | chat | chat | 0,254 |
| 4 | Capital de Perú | simple_query | simple_query | 1,197 |
| 5 | Explica API REST | simple_query | simple_query | 0,362 |
| 6 | Temperatura mañana en Santiago | simple_query | simple_query | 0,078 |
| 7 | Investiga, compara y redacta | multi_step_task | multi_step_task | 0,042 |
| 8 | Organiza entrevista y prepara pauta | multi_step_task | multi_step_task | 0,042 |
| 9 | Busca, resume y crea documento | multi_step_task | multi_step_task | 0,758 |
| 10 | Abre Spotify | direct_tool_action | direct_tool_action | 0,082 |
| 11 | Lista Descargas | direct_tool_action | direct_tool_action | 0,032 |
| 12 | Crea carpeta Entrevistas | direct_tool_action | direct_tool_action | 0,018 |

- Promedio: 0,336 ms.
- P95: 0,866 ms.
- Máximo: 1,197 ms.
- Objetivo de ~300 ms: cumplido con amplio margen; no se necesitó gastar tokens en un modelo para clasificar.

## Plan validado y ejecutado

```json
{
  "version": 1,
  "objective": "Recolectar y resumir dos fuentes de prueba",
  "steps": [
    {
      "id": "collect",
      "tool": "phase3.collect",
      "description": "Recolectar fuentes",
      "arguments": { "topics": ["memoria", "voz"] },
      "depends_on": []
    },
    {
      "id": "summarize",
      "tool": "phase3.summarize",
      "description": "Resumir fuentes",
      "arguments": { "style": "brief" },
      "depends_on": ["collect"]
    }
  ]
}
```

1. Intento de planificación 1: rechazado por Pydantic (`steps` tenía menos de 2 elementos).
2. Intento de planificación 2: válido.
3. `collect`: completado, produjo 2 fuentes en memoria.
4. `summarize`: completado, consumió el resultado anterior.
5. `task_state`: `completed`; `task_steps`: 2 pasos completados.
6. Prueba adicional: dos planes inválidos consecutivos producen `fallback=true` y el mensaje de retorno a conversación; no existe tercer intento.

La prueba sobre la base real quedó como `phase3-acceptance-1784154398045`, con dos filas de pasos y estado `completed`.

## Permisos y autonomía

| Riesgo | Nivel mínimo | Política |
|---|---:|---|
| reading | 1 | Automático desde nivel 1 |
| writing | 3 | Automático desde nivel 3 salvo confirmación propia de la herramienta |
| modification | 4 | Nivel 4 y confirmación cuando la herramienta la declara |
| communication | 4 | Nivel 4 y confirmación cuando la herramienta la declara |
| destructive | 5 | Siempre confirmación explícita y usuario presente |
| financial | 5 | Siempre confirmación explícita y usuario presente |
| administrative | 5 | Siempre confirmación explícita y usuario presente |

Prueba destructiva: autonomía 5, sin confirmación presencial. Resultado `explicit_confirmation_required`, tarea `paused`, handler ejecutado 0 veces. No se simuló una aprobación y no se ejecutó la acción.

## Límites

- Planificador: 2–6 pasos por Pydantic.
- Ejecutor: límite defensivo absoluto de 8 pasos.
- Plan de 9 pasos: rechazado, 0 pasos ejecutados.
- Reintentos automáticos: máximo 1.
- Fixture fallido: 2 llamadas totales (intento + un reintento), luego tarea `failed`.

## Regresiones

- `node tests/test_executive_brain.mjs` — OK.
- Integración de `executive_intent` en `server/aester/brain/router.js` — OK en chat, tarea y acción directa.
- `node server/aester/tests/canonical_action_schema.test.js` — OK.
- `node server/aester/tests/memory_engine.test.js` — OK.
- Registro central: 30 herramientas; todas exponen los campos obligatorios.

## Observaciones

- El planificador real usa el Ollama local configurado; las pruebas inyectan respuestas deterministas para validar reintentos y permisos sin depender de disponibilidad/modelo.
- La ejecución de integraciones n8n no se improvisa: una acción canónica sin handler ejecutivo registrado falla como `tool_unavailable`.
- El backup de fase necesitó una reanudación por el volumen de entornos Python; el pase final registró 0 archivos con error.
