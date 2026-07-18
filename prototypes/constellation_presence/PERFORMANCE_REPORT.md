# Informe de rendimiento

Fecha: 2026-07-15. Equipo: Windows 10.0.26200, Python 3.11.9, PySide6 6.11.0,
12 CPUs lógicos. Todos los escenarios rotaron los 15 estados; no se midió un estado
aislado. Qt usó la plataforma `offscreen`, que rasteriza por software y sirve como
prueba conservadora, no como sustituto de una medición nativa integrada.

| Escenario | CPU proceso promedio | CPU total estimada | CPU p95 total | RSS pico | Delta RSS | FPS |
|---|---:|---:|---:|---:|---:|---:|
| Compañera 96 px, Equilibrado | 21.23% de 1 CPU | 1.77% | 2.87% | 48.63 MiB | +1.27 MiB | 31.05 |
| Estrés: laboratorio + compañera, ambos Completo | 92.91% de 1 CPU | 7.74% | 8.88% | 56.67 MiB | +1.25 MiB | 49.70 combinados |

`psutil` informa 100% por cada CPU lógico; por eso se incluye la estimación dividida
por los 12 CPUs lógicos del equipo. Los JSON crudos están en
`artifacts/performance-presence-equilibrado.json` y
`artifacts/performance-lab-full.json`.

## Lectura

- El candidato realista de Presence mantiene el frame budget objetivo de 30 FPS.
- La memoria se estabilizó con un incremento máximo de 1.27 MiB durante 20 segundos.
- El modo Completo simultáneo en dos superficies es una prueba de estrés y no debe ser
  el default de fondo.
- La reducción adaptativa por tamaño conserva 7 nodos pero baja polvo, radios y glow
  por debajo de 120 px; esto mejora legibilidad y reduce trabajo innecesario.

## Recomendación

**Viable para una integración controlada en modo Equilibrado**, detrás de una bandera
visual y consumiendo estados existentes solo en lectura. El benchmark aislado no cierra
el issue histórico del soak test: antes de activar por defecto debe repetirse el soak
de Presence completo, idealmente por 2 horas, comparando baseline/orb y constelación en
el mismo equipo y con el hotword real activo.

La integración no necesita tocar audio/hotword ni watchdog. Si el soak completo muestra
regresión, el orden de mitigación recomendado es: Discreto en batería, 24 FPS para la
compañera y Bajo consumo al dormir. No se recomienda usar Completo como modo ambiental
por defecto en laptop.
