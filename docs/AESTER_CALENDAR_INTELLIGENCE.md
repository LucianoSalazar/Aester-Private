# Aester Calendar Intelligence

Fecha: 2026-07-03

## Estado

Aester reconoce intenciones de calendario desde backend local y Telegram/n8n:

- agenda de hoy;
- agenda de manana;
- semana;
- crear eventos simples;
- proponer planes semanales;
- preparar bloques de trabajo.

Los eventos locales se guardan en:

`data\aester\google_workspace\Aester Knowledge Center\08_Calendar\aester_calendar_events.json`

## Comandos

- `Aester, que tengo hoy en mi calendario`
- `Aester, agenda trabajar en reportaje manana a las 18:00`
- `Aester, organizame el reportaje de trasplantes esta semana`

## Reglas

- Si falta hora, Aester pregunta antes de agendar.
- Si se propone un plan con varios eventos, Aester pide confirmacion.
- No crea eventos masivos sin confirmacion.
- No cambia ni borra eventos externos desde backend local.

## Google Calendar real

La credencial Google Calendar existe en n8n. El workflow activo `Aester Main Orchestrator` ahora incluye `GOOGLE CALENDAR - Local Bridge`, que envia la intencion al backend. La creacion/lectura cloud real debe quedar en n8n con el nodo oficial Google Calendar y la credencial existente.
