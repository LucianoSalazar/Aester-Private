# Decisiones técnicas — Constelación Aester

## Alcance y aislamiento

El widget real se localizó en `presence/orb_widget.py`, clase `PresenceOrb(QWidget)`,
antes de modificar archivos. Se verificó que no tenía cambios locales. El prototipo
vive exclusivamente en `prototypes/constellation_presence/`; no importa ni modifica
Presence, hotword, watchdog, audio, tray, backend, frontend o configuración de puertos.

## QPainter nativo, sin WebEngine

Se eligió `QWidget` + `QPainter` porque mantiene la decisión arquitectónica existente,
evita un segundo proceso Chromium y permite reutilizar el mismo componente en 640 px,
96 px y 24 px. Se descartaron Canvas/WebGL y QML/ShaderEffect: ambos añadirían otra
capa de runtime y harían menos representativa la medición para la app Qt actual.

## Simulación determinista 2D

Nueve semillas de nodo definen una silueta irregular. Cada nodo tiene fase, órbita,
profundidad y peso propios; las partículas secundarias se asignan una vez con semilla
fija. En cada frame solo se evalúan funciones trigonométricas y no se crea aleatoriedad.
Esto evita jitter, hace reproducibles las capturas y reduce presión sobre el GC.

Se descartó un boids completo. Para 24–96 px, el flocking aporta poca legibilidad y
requiere resolver vecinos cada frame; las órbitas desacopladas producen la respiración
colectiva buscada con coste lineal. El motor conserva suficientes puntos de integración
para sustituir órbitas por boids si una prueba visual posterior demuestra valor real.

## Red y jerarquía visual

Las conexiones se ordenan por distancia entre semillas y se dibujan rectas, con doble
trazo de glow. La densidad es una propiedad de estado: baja y ocasional en reposo, alta
en Pensando y Ejecutando. Los cuatro niveles son: nodos, conexiones, partículas y
destellos sobre nodos de energía alta. La profundidad se simula con tamaño, opacidad,
velocidad y glow, sin cámara 3D.

## Estados y color

El brief dice “14 estados” pero enumera 15 al incluir Emergencia; se implementaron los
15 para no perder comportamiento. Cada estado tiene un color dominante fijo de la
paleta oficial. La transición usa interpolación RGB suavizada entre 400 y 800 ms.
Estados transitorios añaden geometría, no solo color: anillos de escucha, freeze de
comprensión, rutas secuenciales al pensar, partículas viajeras al ejecutar, alineación
en éxito, corte de una conexión en error, dos focos en confusión y colapso en sueño.

## Movimiento y privacidad

La ventana compañera usa el área disponible de cada pantalla, por lo que respeta la
barra de tareas. Las rutas son Bézier cuadráticas con `InOutSine` y duración calculada
para mantener una velocidad instantánea cercana o inferior a 40 px/s. El controlador
expone rectángulos reservados y flags de escritura/video/pantalla completa; no instala
hooks globales de teclado, preservando privacidad y aislamiento. En Windows consulta
solo el rectángulo de la ventana en primer plano para detectar pantalla completa.

Se descartó implementar detección global de inputs de texto dentro del prototipo: eso
requiere UI Automation o hooks del sistema y pertenece a la integración aprobada, no a
la capa visual. El host puede alimentar el hook `set_environment_context()` en lectura.

## Rendimiento y accesibilidad

Los perfiles cambian nodos, partículas, FPS y capas de glow: Completo 9/120/60,
Equilibrado 7/64/30, Discreto 5/28/24, Bajo consumo 5/0/10 y Movimiento reducido
7/42/10 sin desplazamiento. El modo Equilibrado es el default recomendado.

El resultado equilibrado fue 21.23% de un CPU lógico, equivalente a 1.77% de la
capacidad total del equipo de 12 CPUs lógicos, con 48.63 MiB RSS pico y +1.27 MiB de
delta en 20 segundos. La integración es viable de forma controlada en Equilibrado,
pero antes de producción corresponde repetir el soak test de Presence completo sin
cambiar sus umbrales ni el hotword. Ver `PERFORMANCE_REPORT.md`.
