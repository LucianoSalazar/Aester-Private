# Aester Memory Base

Entrega 1 implements a safe, isolated base-memory layer for Aester. It does not replace the existing runtime memory in `data/aester/memory/`, the premium memory JSON, `/api/memory`, or `/api/chat`.

## Scope

This module is limited to:

- seven-layer memory schema;
- save / do-not-save policy;
- conflict resolution policy;
- project state store;
- tool state store;
- seed data with real project/tool state known on 2026-07-03;
- local tests that do not write to production memory files.

It does not connect Supabase, Google Drive cloud, Gmail sending, Calendar bulk creation, n8n workflows, Web Search, Finance, UI, Desktop, CSS, Vite, voice, local models, tokens, or credentials.

## Files

- `memory-schema.js`: canonical record shape, enums, validation, userId normalization, and status validators.
- `memory-store.js`: JSON-backed base memory store, save/no-save rules, search, status, and conflict handling.
- `project-state-store.js`: project status store using `terminado`, `en_progreso`, `bloqueado`, and `pendiente`.
- `tool-state-store.js`: tool status store using `activa`, `pendiente`, and `no_configurada`.
- `default-memory-seed.json`: seed records for the seven layers plus current project/tool states.
- `run-memory-base-tests.js`: safe isolated tests using a temp directory.

## Memory Layers

The schema supports:

1. `profile`
2. `preference`
3. `project`
4. `episode`
5. `tool_state`
6. `safety_rule`
7. `knowledge`

Every record includes `userId`; callers must pass it in reads and writes. The default user is read from `AESTER_DEFAULT_USER_ID`, falling back to `luciano`, but store operations remain parameterized.

## Save Policy

The save policy allows explicit memory requests, stable preferences, safety rules, technical decisions, project/tool state, declared priorities, and future-response behavior.

It rejects filler/test messages, transient emotions, uncertain unconfirmed claims, secrets/tokens/credentials, and Finance/Gmail/Calendar facts that belong to their own persistence modules unless the fragment is a safety rule or tool-state record.

## Conflict Policy

Safety memory has absolute precedence. A non-safety record that attempts to weaken a safety rule is blocked and logged as a conflict. Safety rules can only be superseded by an explicit user safety change with `confirmedSafetyChange: true`.

For non-safety records, explicit user memory outranks inferred assistant memory. Newer memory can supersede older memory only when type and scope match. Old records are marked `superseded`; they are not deleted.

## Testing

Run:

```powershell
node server\aester\memory-base\run-memory-base-tests.js
```

The test writes only to an OS temp directory and deletes it afterward.

## Used By Future Cognition Layer

Entrega 2 adds an isolated cognition layer that reads this module selectively. The cognition layer should call `searchBaseMemory`, `listProjectStates`, and `listToolStates` with an explicit `userId` and optional temp store paths in tests.

It must not dump all memory into a prompt. It should retrieve only the relevant layer for the detected intent, such as Gmail safety rules for Gmail requests, Drive tool state for Drive questions, or project state for "que falta" questions.
