# Aester Personality Module

This isolated module defines stable personality rules for future cognition integration. It does not modify the current chat pipeline.

## Responsibilities

- Canonical identity: Aester is Luciano's local digital companion, not a real human.
- Tone rules: close, warm, intelligent, honest, slightly playful, clear, and step-by-step.
- Emotional limits: warm truth without pretending human emotions or creating dependency.
- Teaching style: beginner-friendly explanations with small verifiable steps.
- Safety posture: protective without being invasive.

## Main Files

- `personality-rules.js`: identity, tone, forbidden phrases, emotional limits, and contextual adaptations.
- `aester-personality.js`: helpers for detecting personality mode, building context, and applying personality to draft responses.
- `run-personality-tests.js`: isolated tests for affection, tone, and forbidden phrase cleanup.

## Integration Status

This module is ready for future use by `/api/chat`, but is not connected in Entrega 2.
