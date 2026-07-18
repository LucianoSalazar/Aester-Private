# AESTER Ecosystem Stabilization Report

## Audit Findings

- Main window loading path: `index.html` is loaded by Vite on port `8001`; the desktop wrapper keeps the frontend/backend port contract.
- Main frontend entrypoint: `src/main.js`.
- New dashboard entrypoint: `src/dashboard/aester-dashboard.js`.
- Legacy visible UI still exists in `index.html` as compatibility DOM: sidebar, topbar, terminal chat, panels, preloader, and avatar shell.
- Message sending in the legacy chat is handled by `handleChatSend()` inside `src/components/chat.js`.
- The dashboard regression was caused by `src/dashboard/aester-dashboard.js`: `onOpenChat()` called `hide()`, and `hide()` removed `aester-dashboard-mode`, added `aester-chat-mode`, and focused `#chat-input`. That intentionally revealed the legacy chat shell whenever a dashboard message or Messages quick access was used.
- Flicker risks found: the old canvas preloader, recurring visual timers, hidden legacy visualizers, and full panel toggles. The new dashboard now keeps its own shell mounted and updates only module/chat regions.

## Fix Summary

- `hide()` is now a compatibility no-op that keeps the dashboard visible and opens the new Messages module.
- Dashboard input and quick pills send through the new dashboard chat module instead of delegating to hidden legacy DOM.
- Quick Access opens real module panels inside the dashboard shell.
- Gallery was replaced by Finance.
- A premium intro is rendered inside the dashboard shell and disappears without reactivating legacy UI.
- Backend module services were added with explicit states and logs.
- Documents expose metadata and a bounded extracted-text preview.
- Calendar includes a monthly view and reminders while Aester is open.
- Dashboard cards now consume real module status and show pending configuration instead of demo data.
- A lightweight guard records and restores `aester-dashboard-mode` if another component removes it.

## Remaining Notes

- Spotify, Weather, and Mail require real credentials/webhooks in `.env`.
- Document text extraction for PDF/DOCX depends on installed `pdf-parse` and `mammoth`, already present in `package.json`.
- Legacy DOM remains present for compatibility, but is hidden while dashboard mode is active.
- System-level Windows notifications are not enabled; reminders surface inside Aester while the app is open.
