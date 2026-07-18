# Aester Finance Links

## Link Web Oficial

`FINANCE_WEB_URL`

https://script.google.com/macros/s/AKfycbxmgPeAz7qoxqDnMb3Te9B24MW9WwiFHK7T8RbmnowrulcEFARoJwPqxZJnhjwNBeIoQQ/exec

## Link Mobile

`FINANCE_MOBILE_URL`

Por defecto usa el mismo link oficial:

https://script.google.com/macros/s/AKfycbxmgPeAz7qoxqDnMb3Te9B24MW9WwiFHK7T8RbmnowrulcEFARoJwPqxZJnhjwNBeIoQQ/exec

Si existe una app mobile dedicada, configurar:

`AESTER_FINANCE_MOBILE_URL=https://...`

## Config Central

Archivo:

`server/aester/finance/finance-config.js`

Exporta:
- `FINANCE_WEB_URL`
- `FINANCE_MOBILE_URL`
- `FINANCE_DEFAULT_URL`
- `getFinanceUrl(options)`
- `financeLinkStatus(options)`
- `mobileUsesFallback()`

## Uso

Desktop/web:

`getFinanceUrl({ device: "desktop" })`

Mobile:

`getFinanceUrl({ device: "mobile" })`

Auto por user-agent:

`getFinanceUrl({ device: "auto", userAgent })`

## Respuestas Esperadas

`Aester, abre Finance`

Devuelve el link web oficial.

`Aester, abre Finance en mi celular`

Devuelve `FINANCE_MOBILE_URL`. Si no hay URL mobile dedicada, usa el link oficial y avisa que mobile queda preparado con fallback.

## Status

`GET /api/finance/status` debe incluir:
- `financeWebUrl`
- `financeMobileUrl`
- `financeDefaultUrl`
- `mobileReady: true`
- `mobileUsesFallback`

No expone secretos.

## Como Actualizar Cuando Exista App Mobile

1. Crear/publicar la app mobile dedicada fuera de este hotfix.
2. Configurar `AESTER_FINANCE_MOBILE_URL`.
3. Reiniciar backend.
4. Verificar `/api/finance/status`.
5. Probar:
   - `Aester, abre Finance`
   - `Aester, abre Finance en mi celular`
   - `Aester, dame el link de Aester Finance mobile`

## Protecciones

- No se borra `finance_store.json`.
- No se resetean gastos.
- No se cambia la logica de registro de gastos.
- No se suben cambios a Apps Script remoto.
