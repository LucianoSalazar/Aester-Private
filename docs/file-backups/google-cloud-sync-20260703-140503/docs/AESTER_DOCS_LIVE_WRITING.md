# Aester Docs Live Writing

Fecha: 2026-07-03

## Estado

Aester puede crear documentos vivos por fases desde:

`POST http://localhost:9999/api/google-workspace/handle`

Los documentos se preparan en:

`data\aester\google_workspace\Aester Knowledge Center\05_Generated_Docs`

Tambien se registran en el indice del Knowledge Center.

## Modos

- `news_draft`
- `report_draft`
- `outline`
- `interview_questions`
- `source_summary`
- `class_summary`
- `email_brief`
- `article_revision`

## Flujo

Ejemplo:

`Aester, crea un Google Docs para una noticia sobre trasplantes y quiero verlo mientras escribes`

Aester:

1. crea un documento local vivo;
2. devuelve link/ruta local inmediatamente;
3. escribe estructura inicial;
4. agrega fases de avance;
5. registra el documento en el indice.

## Fases actuales

- Fase 1: estructura inicial.
- Fase 2: titulo, bajada y lead base.
- Fase 3: contexto y datos pendientes.
- Fase 4: fuentes y preguntas pendientes.
- Fase 5: confirmacion antes de pulir/cerrar.

## Google Docs real

La credencial Google Docs existe en n8n. Para mantener seguridad, el backend no lee ni exporta tokens. La sincronizacion a Google Docs debe ejecutarse desde n8n con el nodo oficial Google Docs usando la credencial ya autorizada.
