# Aester Drive Knowledge Center

Fecha: 2026-07-03

## Estado

Aester tiene un Knowledge Center operativo en el backend local:

`D:\Aester\Aester_Activo\data\aester\google_workspace\Aester Knowledge Center`

Este centro funciona como espejo local seguro y cola documental para Google Drive/n8n. No reemplaza la memoria local rapida de Aester.

## Carpetas creadas

- `00_Inbox`
- `01_Memory`
- `02_Knowledge`
- `03_Sources`
- `04_Journalism`
- `05_Generated_Docs`
- `06_Downloads`
- `07_Finance`
- `08_Calendar`
- `09_Gmail_Drafts_Metadata`
- `10_Backups`
- `99_Logs`

## Indice

- JSON: `02_Knowledge\aester_knowledge_index.json`
- Markdown: `02_Knowledge\Aester Knowledge Index.md`

Cada entrada guarda: `id`, `title`, `type`, `path`, `tags`, `summary`, `createdAt`, `updatedAt`, `source`, `owner` y estado de sync.

## Comandos soportados

- `Aester, guarda esto en tu memoria de Drive: ...`
- `Aester, busca en tu conocimiento trasplantes`
- `Aester, guarda estas fuentes: ...`

## Seguridad

Permitido:

- crear archivos propios de Aester;
- actualizar el indice;
- buscar en el Knowledge Center;
- guardar memoria documental y fuentes.

Prohibido sin confirmacion:

- borrar archivos;
- mover archivos fuera de carpetas Aester;
- cambiar permisos;
- compartir archivos;
- sobrescribir documentos existentes;
- descargar masivamente Drive.

## Nota importante

Las credenciales Google existen en n8n y no se imprimieron ni exportaron. El backend no extrae tokens OAuth de n8n; deja archivos y metadata listos para que el workflow/nodos Google hagan la sincronizacion real.
