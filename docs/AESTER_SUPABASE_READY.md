# Aester Supabase Ready Layer

Fecha: 2026-07-02

## Que quedo preparado

Supabase quedo como capa futura opcional para Aester. No reemplaza el storage local, no migra datos automaticamente y no bloquea Finance, Telegram, Web Search ni Google Workspace si no hay credenciales.

Archivos principales:

- `D:\Aester\Aester_Activo\.env.supabase.example`
- `D:\Aester\Aester_Activo\server\aester\supabase\supabase-config.js`
- `D:\Aester\Aester_Activo\server\aester\supabase\supabase-bridge.js`
- `D:\Aester\Aester_Activo\server\routes\supabase.js`
- `D:\Aester\Aester_Activo\docs\supabase\aester_supabase_schema.sql`

## Endpoints

- `GET /api/supabase/status`
- `POST /api/supabase/test`

Sin variables configuradas, el status esperado es:

```json
{
  "enabled": false,
  "configured": false,
  "connection": "disabled"
}
```

## Variables

Copiar los nombres desde `.env.supabase.example` hacia el entorno real o `.env`:

```text
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

No guardar claves reales en documentacion. No imprimir service role key. La service role key solo debe vivir en backend local seguro.

## Bridge

Funciones disponibles:

- `getSupabaseStatus()`
- `testSupabaseConnection()`
- `saveToolEvent(event)`
- `saveFinanceExpense(expense)`
- `listFinanceExpenses(userId, filters)`
- `savePendingAction(action)`
- `getPendingAction(userId)`
- `saveGoogleDocumentMetadata(metadata)`
- `saveGmailDraftMetadata(metadata)`
- `saveDriveFileReference(metadata)`

Si Supabase no esta configurado, las funciones fallan seguro y guardan metadata local de respaldo cuando corresponde.

## Finance

Finance sigue guardando primero en:

`D:\Aester\Aester_Activo\data\aester\finance\finance_store.json`

Despues intenta espejo Supabase. Si Supabase falla o esta disabled, el gasto local queda guardado igual.

## Seguridad y RLS

Recomendado:

- Activar Row Level Security.
- Separar datos por `user_id`.
- No usar service role en frontend.
- No exponer claves por Telegram.
- No guardar tokens Google en Supabase en esta fase.
- Usar Supabase como espejo opcional hasta completar una migracion gradual.

## Schema

El SQL sugerido esta en:

`D:\Aester\Aester_Activo\docs\supabase\aester_supabase_schema.sql`

Incluye:

- `aester_users`
- `aester_tool_events`
- `aester_finance_expenses`
- `aester_pending_actions`
- `aester_google_docs`
- `aester_gmail_drafts`
- `aester_drive_refs`

No se ejecuto automaticamente.

## Pruebas

Sin credenciales:

1. `GET http://localhost:9999/api/supabase/status`
2. Registrar un gasto normal.
3. Verificar que `/api/chat`, `/api/finance/handle` y Telegram no dependen de Supabase.

Con credenciales:

1. Completar variables.
2. Reiniciar backend.
3. `POST http://localhost:9999/api/supabase/test`
4. Registrar gasto y revisar `aester_finance_expenses`.

## Rollback

No hay migracion destructiva. Para rollback:

1. Quitar variables Supabase del entorno.
2. Reiniciar backend.
3. Confirmar `GET /api/supabase/status` con `connection: disabled`.
4. Si se quiere revertir codigo, usar backups en `D:\Aester\Aester_Activo\docs\file-backups`.

Backups creados para esta fase:

- `D:\Aester\Aester_Activo\docs\n8n-backups\database-before-supabase-ready-20260702-230150.sqlite`
- `D:\Aester\Aester_Activo\docs\file-backups\index.js.before-google-supabase-20260702-230220.bak`
- `D:\Aester\Aester_Activo\docs\file-backups\finance-tools.js.before-google-supabase-20260702-230220.bak`
- `D:\Aester\Aester_Activo\docs\file-backups\core.js.before-google-supabase-20260702-231714.bak`
