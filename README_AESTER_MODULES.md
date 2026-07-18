# AESTER Modules

This build keeps the new dashboard as the single visible shell. Messages, quick access panels, intro, and module actions now run inside that shell instead of switching back to the legacy chat UI.

## Configuration

Copy `.env.example` to `.env` and fill only the services you actually use.

- `AESTER_INTRO_ENABLED`, `AESTER_INTRO_MODE`, `AESTER_INTRO_SKIP_AFTER_SECONDS`
- `AESTER_SPOTIFY_*` for Spotify playback status and controls
- `AESTER_WEATHER_*` for real weather data
- `AESTER_N8N_MAIL_*` for mail through an n8n webhook
- `AESTER_DOCUMENTS_PATH`, `AESTER_INDEX_PATH`, `AESTER_NOTES_PATH`, `AESTER_CALENDAR_PATH`
- `AESTER_FINANCE_PATH` if Aester Finance lives outside the known local paths

## Module States

Modules never invent connected data. If credentials or webhooks are missing, the panel shows `requires_config` and logs the technical detail under `data/logs/aester-modules.jsonl`.

Local modules are available without external credentials:

- Documents: upload `.txt`, `.md`, `.pdf`, `.docx`, store metadata, and extract text when dependencies allow it.
- Notes: create, edit, search, and delete local JSON notes.
- Calendar: create, edit, and delete local JSON events.
- Navigator: opens Chrome when found, otherwise the default browser.
- More: future app registry.

External modules:

- Spotify: uses Spotify Web API refresh token.
- Weather: currently supports OpenWeatherMap when configured.
- Mail: posts actions to the configured n8n webhook.
- Finance: opens a configured or detected local Aester Finance folder/app.

## API Surface

- `GET /api/modules/status`
- `GET /api/modules/spotify/status`
- `POST /api/modules/spotify/control`
- `GET /api/modules/weather/status`
- `POST /api/modules/browser/open`
- `GET|POST /api/modules/documents`, `DELETE /api/modules/documents/:id`
- `GET|POST /api/modules/notes`, `DELETE /api/modules/notes/:id`
- `GET|POST /api/modules/calendar`, `DELETE /api/modules/calendar/:id`
- `GET /api/modules/mail/status`, `POST /api/modules/mail/query`, `POST /api/modules/mail/open`
- `GET /api/modules/finance/status`, `POST /api/modules/finance/open`
- `GET /api/modules/more`
