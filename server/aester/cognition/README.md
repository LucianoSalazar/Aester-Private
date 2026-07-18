# Aester Cognition Module

This isolated module implements Entrega 2 cognition primitives without connecting them to `/api/chat`.

## Responsibilities

- Detect lightweight intent from a user message.
- Detect related project and tool.
- Retrieve selective context from `memory-base`.
- Evaluate safety rules.
- Build a prompt context object.
- Prepare adapter functions for future chat integration.
- Never execute tools during Entrega 2.

## Main Files

- `context-retriever.js`: selective memory/project/tool/safety retrieval.
- `prompt-context-builder.js`: creates the structured prompt context object.
- `cognitive-adapter.js`: future-facing adapter for `/api/chat`.
- `cognitive-loop.js`: orchestrates intent, retrieval, safety, memory suggestion, and response shaping.
- `run-cognition-tests.js`: isolated tests using `test-user-cognition` and temp stores.

## Integration Status

Not connected to `/api/chat`. Future integration requires explicit confirmation from Luciano because chat/core/router files are owned by parallel work.
