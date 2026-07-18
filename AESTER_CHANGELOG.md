# AESTER Changelog

## Dashboard Ecosystem Stabilization

- Kept the AESTER dashboard mounted as the single visible UI shell.
- Prevented dashboard message submission and Messages quick access from switching to the legacy interface.
- Added premium lightweight intro controlled by environment flags.
- Added modular backend services and `/api/modules/*` routes.
- Added real local persistence for documents, notes, and calendar events.
- Added honest pending states for Spotify, weather, mail n8n, and Finance when configuration is missing.
- Added module event logging to `data/logs/aester-modules.jsonl`.
- Replaced Gallery quick access with Aester Finance.
- Added document detail and extracted-text preview without claiming completed RAG indexing.
- Added a monthly calendar view, zero-minute reminder support, and in-app reminder polling.
- Kept Notes edit/delete actions functional after filtered searches.
- Removed demo weather, Spotify, clock, and chat content from the dashboard first render.
- Added dashboard lifecycle, panel, intro, chat, and legacy-UI recovery logs.
