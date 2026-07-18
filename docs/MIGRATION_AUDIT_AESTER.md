# Auditoria y migracion Aester

Fecha: 2026-06-15

## Proyectos encontrados

- `C:\Users\salaz\OneDrive\Desktop\Aester`: base Python/OpenJarvis adaptada a Aester, con memoria JSON, personalidad, Ollama, herramientas locales y configs.
- `C:\Users\salaz\OneDrive\Desktop\Aester-Desktop-Build`: version mas completa y reciente del core Python. Fuente principal usada para migrar memoria, personalidad, Ollama y herramientas.
- `C:\Users\salaz\OneDrive\Desktop\Aester_BACKUP_CRASH_FIX`: backup cercano a `Aester`; util como respaldo, no como fuente principal.
- `C:\Users\salaz\OneDrive\Desktop\Aester_BUILD_ETAPA3_OK`: snapshot de etapa, util como respaldo, no migrado directamente.
- `C:\Users\salaz\OneDrive\Desktop\aester_final_v0_7`: version Flask/Python con memoria SQLite, app catalog, Guardian, ingesta de archivos y Automation Core.
- `C:\Users\salaz\OneDrive\Desktop\LAB AESTER`: laboratorio con zips e imagenes; no migrado por contener paquetes/artefactos de investigacion.
- `C:\Users\salaz\OneDrive\Desktop\Aester 6,5`: carpeta encontrada sin archivos visibles en el barrido.
- `C:\Users\salaz\OneDrive\Desktop\carpetaaa aester`: carpeta encontrada sin archivos visibles en el barrido.
- `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI`: nueva interfaz conservada como base principal.

## Funcionalidades recuperadas

- Sistema de memoria por categorias desde `.aester/memory`.
- Personalidad Aester: identidad propia, tono chileno natural, reglas anti-respuesta generica y sanitizacion de nombres Jarvis/OpenJarvis.
- Configuracion Ollama local con fallback de modelos (`aester-fast`, `qwen2.5-coder`, `phi3`, etc.).
- Router de intenciones para memoria, calculo, archivos, carpetas, musica, correos y modo tecnico.
- Herramientas locales seguras: calculo, listar/contar/buscar archivos, crear carpetas, crear estructura de proyecto, preparar ordenamiento, enlaces y borradores.
- Automation Core basico desde `aester_final_v0_7`: catalogo, estados de configuracion, enable/disable, ejecucion manual, historial y automatizaciones custom.
- Paneles actuales conectados a datos Aester: memoria, skills, schedule, status y model status.

## Archivos migrados o creados

- `data/aester/memory/*.json`: memoria antigua copiada desde `Aester-Desktop-Build\.aester\memory`.
- `server/aester/memory.js`
- `server/aester/persona.js`
- `server/aester/ollama.js`
- `server/aester/router.js`
- `server/aester/tools.js`
- `server/aester/core.js`
- `server/aester/automations.js`
- `server/routes/automations.js`
- Rutas adaptadas: `server/routes/chat.js`, `memory.js`, `status.js`, `skills.js`, `schedule.js`.
- Configuracion adaptada: `config.json`, `src/config/agent.json`.

## Descartado o no migrado

- UI antigua Python/PySide/Tk: obsoleta frente a la nueva interfaz.
- Orb antiguo de `aester_orb`: no migrado para no reemplazar ni romper el orbe actual.
- Backups duplicados (`Aester_BACKUP_CRASH_FIX`, `Aester_BUILD_ETAPA3_OK`): conservar como referencia, no copiar.
- `.venv`, `uv.lock`, herramientas Piper completas, zips y binarios de laboratorio: no copiar por peso y duplicacion.
- SQLite completo de `aester_final_v0_7`: no copiado; se rescato el diseno de automatizaciones, no la app Flask.
- Integraciones sensibles completas (Telegram/Gmail/Drive real): quedan como catalogo y estados de configuracion hasta validar credenciales/permisos.

## Estado de verificacion

- `node --check` en backend completo: OK.
- `npm run build`: OK, con warnings existentes de GSAP/chunk grande.
- API local verificada en `http://127.0.0.1:8001/api/config`: responde `Aester`.
- Chat local de memoria verificado sin gateway: OK.
- Browser integrado verificado: titulo `Aester`, orbe presente, chat presente, sin errores de consola.

## Pendiente para version funcional completa

- Instalar o confirmar modelos Ollama (`aester-fast` recomendado) y probar conversacion generativa.
- Completar acciones reales con confirmacion para mover/copiar archivos.
- Integrar credenciales reales para Gmail/Drive/Telegram solo con permisos explicitos.
- Crear UI especifica para Automation Core o enlazarlo al panel existente.
- Agregar tests automatizados para memoria, router, herramientas y automatizaciones.
- Definir scheduler real para ejecutar automatizaciones programadas.
