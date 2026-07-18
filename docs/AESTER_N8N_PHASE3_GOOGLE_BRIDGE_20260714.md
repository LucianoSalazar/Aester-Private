# Fase 3 — Google Bridge aislado

Fecha: 2026-07-14

## Resultado

- El backend ya no llama directamente al webhook de Google en n8n: usa `http://127.0.0.1:8787/internal/google`.
- El Gateway exige loopback y `X-Aester-Secret`, valida cada operacion con un esquema estricto y solo reenvia al webhook local exacto de n8n.
- No se aceptan URLs suministradas por el cliente, redirecciones ni respuestas mayores de 64 KiB.
- Timeout del Bridge: 8 segundos.
- Circuit breaker del cliente: abre durante 30 segundos despues de 3 fallos consecutivos.
- El estado de credenciales ya no afirma que Google fue verificado sin una operacion real.
- El workflow guarda ejecuciones fallidas, pero no ejecuciones exitosas ni manuales.
- El generador del workflow es idempotente; dos ejecuciones consecutivas conservan exactamente 11 salidas y una unica ruta `calendar_delete`.

## Evidencia

- Pruebas Fase 1, Fase 2 y Fase 3: 3/3 aprobadas.
- Caso valido `calendar_list`: reenviado sin secreto interno hacia n8n y sin redirecciones.
- Payload con campo URL: rechazado antes de cualquier llamada saliente.
- Tres fallos consecutivos: circuito abierto; una cuarta llamada no alcanza la red.
- n8n 2.21.7 reiniciado en `127.0.0.1:5678` y los tres workflows quedaron activos.
- Secure Gateway reiniciado en `127.0.0.1:8787`.

La validacion funcional con OAuth real se reserva para la Fase 5, despues de completar las pruebas negativas obligatorias.
