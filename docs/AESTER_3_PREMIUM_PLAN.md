# Aester 3 Premium - Plan de integracion

Fecha: 2026-06-17
Carpeta oficial: `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`
Checkpoint previo: `C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-3-Premium-Checkpoint-20260617-232515.zip`

## Reglas de trabajo

- No migrar carpetas antiguas.
- No reemplazar la carpeta actual.
- No redisenar la interfaz.
- No tocar el orbe, colores, layout ni paneles.
- No romper voz, microfono, Ollama, acciones locales, n8n ni app de escritorio.
- Unico ajuste visual permitido: hacer ocultable/mostrable la barra de input del chat.

## Objetivo

Convertir Aester en una base "Aester 3 Premium" local, modular y estable:

- memoria real y consultable;
- cerebro/router con intenciones mas claras;
- modos de personalidad;
- investigacion academica inicial;
- herramientas de productividad y documentos;
- integraciones preparadas para n8n;
- seguridad y validacion basica;
- documentacion de uso y mantenimiento.

## Investigacion realizada

Se revisaron opciones open-source utiles para agentes locales:

- Memoria: [mem0](https://github.com/mem0ai/mem0), [Letta](https://github.com/letta-ai/letta), [Zep](https://github.com/getzep/zep), [Graphiti](https://github.com/getzep/graphiti).
- Agentes/router: [LangChain JS](https://github.com/langchain-ai/langchainjs), [LangGraph JS](https://github.com/langchain-ai/langgraphjs), [AutoGen](https://github.com/microsoft/autogen), [CrewAI](https://github.com/crewAIInc/crewAI).
- RAG/vector: [LlamaIndex](https://github.com/run-llama/llama_index), [Haystack](https://github.com/deepset-ai/haystack), [Chroma](https://github.com/chroma-core/chroma), [LanceDB](https://github.com/lancedb/lancedb).
- Busqueda academica: [Semantic Scholar API](https://www.semanticscholar.org/product/api) y [documentacion oficial](https://api.semanticscholar.org/api-docs/).
- Busqueda web local opcional: [SearXNG](https://github.com/searxng/searxng).
- Busqueda ligera local: [FlexSearch](https://github.com/nextapps-de/flexsearch).
- Validacion: [Zod](https://github.com/colinhacks/zod).
- Documentos: [Mammoth.js](https://github.com/mwilliamson/mammoth.js/), [docx](https://github.com/dolanmiu/docx), [pdf-parse](https://github.com/mehmet-kozan/pdf-parse).
- Voz local futura: [Piper](https://github.com/rhasspy/piper).
- Creatividad visual futura: [AUTOMATIC1111 Stable Diffusion WebUI](https://github.com/AUTOMATIC1111/stable-diffusion-webui).

## Decision de dependencias

Instalar solo dependencias livianas o claramente utiles:

- `flexsearch`: indice de texto local para memoria premium, sin servidor externo.
- `zod`: validacion de rutas, acciones y datos antes de ejecutar herramientas.
- `mammoth`: lectura de archivos `.docx` locales.
- `docx`: generacion de documentos Word simples desde Aester.
- `pdf-parse`: extraccion basica de texto desde PDF.

No instalar por ahora:

- Letta, Zep, Graphiti, Chroma, LanceDB, Haystack, LlamaIndex, LangChain/LangGraph, AutoGen, CrewAI.
- Motivo: agregan servicios, runtimes, dependencias nativas o peso de framework. Quedan documentados como futuras opciones premium, apagadas por defecto.
- Piper y Stable Diffusion quedan como integraciones futuras opcionales porque requieren binarios/modelos externos.

## Arquitectura modular propuesta

Todo lo nuevo vive bajo `server/aester/`:

- `brain/`: router premium y clasificacion de intenciones.
- `memory/`: memoria premium local, busqueda, contexto relevante y resumen.
- `personality/`: modos de respuesta y personalidad operativa.
- `research/`: Semantic Scholar y busqueda investigativa.
- `documents/`: lectura/generacion de documentos.
- `journalism/`: plantillas de noticia, reportaje y fuentes.
- `finance/`: ayuda de finanzas personales sin consejo financiero profesional.
- `creativity/`: preparacion de prompts e ideas creativas.
- `actions/`: registro de acciones locales extendidas.
- `safety/`: validacion, confirmacion y registros de seguridad.
- `automation/`: base para n8n y automatizaciones.
- `integrations/`: clientes externos futuros.
- `knowledge/`: base futura para RAG/indices de documentos.
- `voice/`: puente futuro para TTS/STT local.

La capa premium no reemplaza los modulos existentes: los envuelve y suma capacidades puntuales.

## Alcance de esta fase

Implementado en esta fase:

- input del chat ocultable/mostrable con `localStorage`;
- router premium encima del router existente;
- memoria premium JSON + FlexSearch;
- contexto premium agregado al prompt de Ollama;
- busqueda academica por Semantic Scholar API;
- generacion basica de documentos Word;
- extraccion de texto desde `.txt`, `.md`, `.docx` y `.pdf`;
- herramientas de periodismo, creatividad y finanzas en modo local;
- validacion y allowlist extendida;
- documentacion completa.

Fuera de alcance por seguridad/peso:

- scraping agresivo de Google Scholar;
- envio automatico de correos o mensajes;
- movimiento/borrado de archivos sin confirmacion;
- servidores vectoriales pesados;
- modelos de imagen o voz instalados automaticamente.

## Riesgos y mitigaciones

- Puertos o procesos existentes: no se cambia la app desktop ni la forma de iniciar servidores.
- Dependencias nuevas: son de uso local y sin servidores obligatorios.
- Internet: Semantic Scholar requiere internet solo cuando se usa busqueda academica; la interfaz y memoria siguen locales.
- Documentos: lectura limitada y con rutas locales; no se ejecuta contenido.
- Finanzas: Aester puede ordenar informacion y calculos, pero no entrega consejo financiero profesional.

## Verificacion esperada

- `npm run build` debe seguir funcionando.
- La interfaz debe seguir abriendo en navegador.
- `start_aester.bat` debe seguir abriendo la app de escritorio.
- Voz, microfono, Ollama, acciones locales y n8n deben mantenerse.
- El orbe, layout, colores y paneles no deben cambiar.
