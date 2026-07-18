"""Strict Pydantic contract for Aester executive plans."""

from __future__ import annotations

import json
import sys
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PlanStep(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    id: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    tool: str = Field(min_length=1, max_length=120)
    description: str = Field(min_length=1, max_length=300)
    arguments: dict[str, Any]
    depends_on: list[str] = Field(default_factory=list, max_length=7)


class ExecutivePlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    version: Literal[1]
    objective: str = Field(min_length=3, max_length=600)
    steps: list[PlanStep] = Field(min_length=2, max_length=6)

    @model_validator(mode="after")
    def validate_graph(self) -> "ExecutivePlan":
        seen: set[str] = set()
        for step in self.steps:
            if step.id in seen:
                raise ValueError(f"duplicate step id: {step.id}")
            missing = [dependency for dependency in step.depends_on if dependency not in seen]
            if missing:
                raise ValueError(f"step {step.id} depends on unknown or future steps: {missing}")
            seen.add(step.id)
        return self


def main() -> int:
    try:
        payload = json.loads(sys.stdin.read() or "{}")
        plan = ExecutivePlan.model_validate(payload.get("plan"))
        print(json.dumps({"ok": True, "plan": plan.model_dump()}, ensure_ascii=False))
        return 0
    except Exception as exc:
        errors = exc.errors() if hasattr(exc, "errors") else [{"msg": str(exc)}]
        print(json.dumps({"ok": False, "errors": errors}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
