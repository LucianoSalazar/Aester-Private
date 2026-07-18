# Aester Presence — matriz real de capacidades

Fecha de validación: 2026-07-14. Evidencia principal:
`runtime/presence_capability_validation.json`, `runtime/presence_integrations_validation.json` y
`runtime/presence_n8n_phase5_repair.json`.

Los estados describen lo que funciona desde el núcleo que usa Presence, no sólo lo que aparece dibujado en la UI.
`SÓLO UI` indica que el módulo REST/UI funciona, pero el clasificador central todavía no lo ofrece a Presence.

## Productividad

| Capacidad | Estado | Evidencia y límite real |
|---|---|---|
| Gmail: conexión/lectura | REQUIERE CREDENCIAL · REQUIERE NODO N8N | OAuth inválido y el bridge no tiene lectura limitada. No se envió correo. |
| Gmail: borrador | PARCIAL · REQUIERE CREDENCIAL · REQUIERE CONFIRMACIÓN | El nodo existe, pero no se probó con OAuth inválido. |
| Gmail: envío | DESCARTADA POR SEGURIDAD | Existe nodo, pero no se ejecuta sin autorización explícita del usuario. |
| Google Calendar: hoy/mañana | REQUIERE CREDENCIAL | Nodo real ejecutado; grant OAuth inválido/vencido/revocado. |
| Google Calendar: crear/eliminar | REQUIERE CREDENCIAL · REQUIERE CONFIRMACIÓN | El ciclo existe y falla limpio con HTTP 503 antes de crear. |
| Calendar local | SÓLO UI | Crear, listar y eliminar temporal: ciclo real completo y sin residuos. |
| Google Docs | REQUIERE CREDENCIAL · REQUIERE NODO N8N | Creación existe; falta papelera/eliminación, por eso no se dejó un documento temporal. |
| Google Drive | REQUIERE CREDENCIAL · REQUIERE NODO N8N | Búsqueda existe; falta papelera/eliminación segura. |
| Notas locales | SÓLO UI | Crear, buscar y eliminar temporal: 4/4; no hay acción central para Presence. |
| Recordatorios locales | PARCIAL · SÓLO UI | Eventos y cálculo de avisos existen; no hay acción central ni prueba de notificación física. |
| Agenda diaria | PARCIAL · SÓLO UI | Listado local existe; Calendar Google requiere renovar OAuth. |
| Resumen de correos | NO IMPLEMENTADA · REQUIERE NODO N8N | No existe lectura limitada que pueda alimentar el resumen. |
| Búsqueda de documentos | PARCIAL · SÓLO UI | Módulo local lista documentos, pero no hay búsqueda documental central completa. |
| Documento Word local | PARCIAL | Acción central existe; no se repitió creación real porque no hay papelera central habilitada. |
| Preparación de reuniones | NO IMPLEMENTADA | No existe herramienta compuesta y verificable. |

## Multimedia

| Capacidad | Estado | Evidencia y límite real |
|---|---|---|
| Abrir/buscar en Spotify | FUNCIONAL | URI/aplicación abierta y búsqueda real. |
| Reproducir en Spotify | PARCIAL | Deja la búsqueda lista; `auto_played=false`. |
| Pausar/reanudar Spotify | NO IMPLEMENTADA | No hay API Spotify ni control multimedia local registrado. |
| Abrir/buscar en YouTube | FUNCIONAL | URL de búsqueda abierta realmente. |
| Abrir un resultado YouTube | PARCIAL | Se abre la búsqueda; no se hace clic ciego en un resultado. |
| Reproducir/pausar YouTube | NO IMPLEMENTADA | No hay API de reproducción ni control del reproductor. |
| Volumen de Windows | REQUIERE ACCIÓN LOCAL | No existe acción permitida central. |
| Dispositivos de audio | PARCIAL | Captura/STT seleccionan dispositivo; no hay selector por voz central. |

## Windows y archivos

| Capacidad | Estado | Evidencia y límite real |
|---|---|---|
| Abrir Chrome | FUNCIONAL · SÓLO UI | Chrome abrió el `/api/status` local; el comando no está en el registro central de Presence. |
| Abrir aplicaciones | PARCIAL | Chrome, Spotify y destinos web funcionan; no hay registro amplio de aplicaciones. |
| Abrir carpetas | PARCIAL | Se pueden validar/listar carpetas seguras, pero no existe `open_folder` central. |
| Buscar/listar archivos | PARCIAL | `list_folder_preview` real, limitado y sin búsqueda recursiva. |
| Crear carpetas | FUNCIONAL | Acción central, rutas permitidas, idempotencia y limpieza real comprobadas. |
| Consultar batería | REQUIERE ACCIÓN LOCAL | Windows respondió al probe; no está expuesto como herramienta central. |
| Consultar almacenamiento | REQUIERE ACCIÓN LOCAL | Probe real disponible; no hay herramienta central. |
| Consultar red | REQUIERE ACCIÓN LOCAL | Interfaces activas observadas; no hay herramienta central. |
| Consultar procesos | REQUIERE ACCIÓN LOCAL | Conteo real observado; no se exponen nombres ni control irrestricto. |
| Mover archivos | REQUIERE CONFIRMACIÓN | Dry-run real aprobado; movimiento efectivo permanece confirmado y limitado a rutas seguras. |
| Papelera | DESCARTADA POR SEGURIDAD | `send_to_trash` está deshabilitada hasta integrar reciclaje seguro. |
| Reiniciar servicios | PARCIAL · REQUIERE CONFIRMACIÓN | Watchdog reinicia sólo backend verificado; no existe acción general irrestricta. |

## Estado de Aester y Presence

| Capacidad | Estado | Evidencia y límite real |
|---|---|---|
| Conversación por el núcleo central | FUNCIONAL | UI y Presence usan `/api/chat` y `handleAesterChat`; paridad real comprobada. |
| Abrir UI | FUNCIONAL | Comando local exclusivo de ciclo de vida. |
| Mostrar/ocultar orbe | FUNCIONAL | Bandeja, botón y comandos leen la misma máquina de estados. |
| Silenciar/activar hotword | FUNCIONAL | Botón, bandeja, `Ctrl+Alt+M` y comandos locales. |
| Backend | FUNCIONAL | `/api/status` HTTP 200. |
| Frontend | FUNCIONAL | Recuperado por `ProcessManager`; HTTP 200 en las 180 muestras del soak final. |
| n8n | FUNCIONAL · PARCIAL EN GOOGLE | `/healthz` 200 y workflows activos; OAuth Google bloquea esas ramas. |
| Ollama | FUNCIONAL | `/api/tags` HTTP 200 y brain endpoint HTTP 200. |
| Credenciales | PARCIAL | Se reporta estado sin secretos; Google requiere reautorización. |
| TTS Presence | FUNCIONAL | SAPI local con primer audio medido; endpoint central enumera cinco motores. |
| STT Presence | FUNCIONAL | Faster Whisper local instalado y Vosk local para hotword. |
| Conversación continua | FUNCIONAL · OPT-IN | Apagada por defecto, one-shot por turno y cierre por vacío/inactividad. |
| Retirada limpia | FUNCIONAL | Dos cierres completos, 0 PID residual y tarea programada intacta. |
| Recuperación automática | FUNCIONAL PARA BACKEND | PID/cwd/puerto verificados, PID nuevo saludable y mismo frontend sobreviviente; n8n no se reinicia automáticamente. |

## Decisión de expansión

No se añadieron veinte comandos nuevos. Los bloqueos prioritarios son externos o estructurales: renovar OAuth,
añadir lectura Gmail y añadir limpieza Docs/Drive. Implementar volumen, procesos o control multimedia antes de eso
haría crecer una superficie de Windows que Presence todavía no necesita y contradiría la lista permitida actual.
