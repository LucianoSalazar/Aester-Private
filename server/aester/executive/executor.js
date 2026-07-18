import { setTimeout as delay } from 'node:timers/promises';
import { authorizationDecision } from './autonomy.js';
import { getTool } from '../actions/tool_registry.js';
import { createTaskState, recordTaskStep, updateTaskState } from '../memory/executive_store.js';

export const MAX_PLAN_STEPS = 8;
export const MAX_TOOL_RETRIES = 1;

function runWithTimeout(handler, args, context, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('tool_timeout')), timeoutMs);
  });
  return Promise.race([
    Promise.resolve().then(() => handler(args, context)),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

export async function executePlan(plan = {}, options = {}) {
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  if (steps.length < 1 || steps.length > MAX_PLAN_STEPS) {
    return { ok: false, error: 'plan_step_limit_exceeded', max_steps: MAX_PLAN_STEPS, executed_steps: 0 };
  }

  const task = createTaskState({
    id: options.task_id,
    objective: plan.objective || 'Tarea ejecutiva',
    remaining: steps.map((step) => step.id),
    decisions: [`autonomy_level=${Number(options.autonomy_level || 0)}`],
  });
  const results = {};

  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    const tool = getTool(step.tool);
    if (!tool || typeof tool.handler !== 'function' || tool.enabled === false) {
      recordTaskStep({ task_id: task.id, step_index: index, tool_name: step.tool, input: step.arguments, status: 'failed', error: 'tool_unavailable' });
      updateTaskState(task.id, { status: 'failed', error: `tool_unavailable:${step.tool}`, remaining: steps.slice(index).map((item) => item.id) });
      return { ok: false, task_id: task.id, error: 'tool_unavailable', step: step.id, results };
    }

    const authorization = authorizationDecision(tool, options);
    if (!authorization.allowed) {
      recordTaskStep({ task_id: task.id, step_index: index, tool_name: step.tool, input: step.arguments, status: 'blocked', error: authorization.reason });
      updateTaskState(task.id, {
        status: authorization.requires_confirmation ? 'paused' : 'failed',
        error: `${authorization.reason}:${step.tool}`,
        remaining: steps.slice(index).map((item) => item.id),
        decisions: [`blocked_risk=${authorization.risk}`, `confirmation_required=${authorization.requires_confirmation}`],
      });
      return { ok: false, blocked: true, task_id: task.id, step: step.id, authorization, results };
    }

    let completed = false;
    let lastError;
    for (let attempt = 0; attempt <= MAX_TOOL_RETRIES; attempt += 1) {
      recordTaskStep({ task_id: task.id, step_index: index, attempt, tool_name: step.tool, input: step.arguments, status: 'running' });
      try {
        const output = await runWithTimeout(
          tool.handler,
          step.arguments || {},
          { task_id: task.id, step, results },
          Number(tool.timeout_ms || 10000),
        );
        recordTaskStep({ task_id: task.id, step_index: index, attempt, tool_name: step.tool, input: step.arguments, output, status: 'completed' });
        results[step.id] = output;
        completed = true;
        break;
      } catch (error) {
        lastError = error;
        recordTaskStep({ task_id: task.id, step_index: index, attempt, tool_name: step.tool, input: step.arguments, status: 'failed', error: error.message });
        if (attempt < MAX_TOOL_RETRIES) await delay(Number(options.retry_backoff_ms ?? 100));
      }
    }
    if (!completed) {
      updateTaskState(task.id, { status: 'failed', error: lastError?.message || 'tool_failed', remaining: steps.slice(index).map((item) => item.id) });
      return { ok: false, task_id: task.id, error: lastError?.message || 'tool_failed', step: step.id, attempts: MAX_TOOL_RETRIES + 1, results };
    }
    updateTaskState(task.id, { remaining: steps.slice(index + 1).map((item) => item.id) });
  }

  const completedTask = updateTaskState(task.id, { status: 'completed', remaining: [], decisions: ['plan_completed'] });
  return { ok: true, task_id: task.id, task: completedTask, results, executed_steps: steps.length };
}
