import { describe, expect, it } from 'vitest';
import {
  buildPromptDiffRows,
  clearEditorRunState,
  finishEditorRun,
  MAX_RUN_HISTORY,
  startEditorRun,
  summarizePromptDiffRows,
} from '../services/editorRuntime';
import { EditorRunState } from '../types';

describe('startEditorRun', () => {
  it('creates a newest-first running history entry and mirrors it to state', () => {
    const nextState = startEditorRun(undefined, {
      runId: 'run-1',
      resolvedPrompt: 'Write a summary.',
      modelName: 'gpt-4o',
      startedAt: 100,
    });

    expect(nextState).toMatchObject({
      activeRunId: 'run-1',
      resolvedPrompt: 'Write a summary.',
      output: '',
      error: undefined,
      isRunning: true,
      status: 'running',
      modelName: 'gpt-4o',
      updatedAt: 100,
    });

    expect(nextState.history).toHaveLength(1);
    expect(nextState.history?.[0]).toMatchObject({
      id: 'run-1',
      resolvedPrompt: 'Write a summary.',
      modelName: 'gpt-4o',
      status: 'running',
      startedAt: 100,
    });
  });

  it('caps runtime history to the supported maximum', () => {
    const state = Array.from({ length: MAX_RUN_HISTORY + 2 }).reduce<EditorRunState | undefined>((current, _, index) => {
      return startEditorRun(current, {
        runId: `run-${index + 1}`,
        resolvedPrompt: `Prompt ${index + 1}`,
        modelName: 'gemini-3-flash-preview',
        startedAt: index + 1,
      });
    }, undefined);

    expect(state?.history).toHaveLength(MAX_RUN_HISTORY);
    expect(state?.history?.[0].id).toBe(`run-${MAX_RUN_HISTORY + 2}`);
    expect(state?.history?.at(-1)?.id).toBe('run-3');
  });
});

describe('finishEditorRun', () => {
  it('marks a matching run as successful and records duration', () => {
    const runningState = startEditorRun(undefined, {
      runId: 'run-1',
      resolvedPrompt: 'Summarize this text.',
      modelName: 'claude-3-5-sonnet',
      startedAt: 250,
    });

    const nextState = finishEditorRun(runningState, {
      runId: 'run-1',
      status: 'success',
      output: 'Summary result',
      finishedAt: 700,
    });

    expect(nextState).toMatchObject({
      activeRunId: undefined,
      resolvedPrompt: 'Summarize this text.',
      output: 'Summary result',
      error: undefined,
      isRunning: false,
      status: 'success',
      modelName: 'claude-3-5-sonnet',
      updatedAt: 700,
    });

    expect(nextState.history?.[0]).toMatchObject({
      id: 'run-1',
      status: 'success',
      output: 'Summary result',
      finishedAt: 700,
      durationMs: 450,
    });
  });

  it('marks cancelled runs without turning them into failures', () => {
    const runningState = startEditorRun(undefined, {
      runId: 'run-2',
      resolvedPrompt: 'Generate options.',
      modelName: 'gemini-3-flash-preview',
      startedAt: 1000,
    });

    const nextState = finishEditorRun(runningState, {
      runId: 'run-2',
      status: 'cancelled',
      finishedAt: 1250,
    });

    expect(nextState).toMatchObject({
      activeRunId: undefined,
      resolvedPrompt: 'Generate options.',
      output: '',
      error: undefined,
      isRunning: false,
      status: 'cancelled',
      updatedAt: 1250,
    });

    expect(nextState.history?.[0]).toMatchObject({
      id: 'run-2',
      status: 'cancelled',
      finishedAt: 1250,
      durationMs: 250,
    });
  });
});

describe('clearEditorRunState', () => {
  it('returns a clean idle state and removes history', () => {
    const runningState = startEditorRun(undefined, {
      runId: 'run-1',
      resolvedPrompt: 'Hello',
      modelName: 'gpt-4o',
      startedAt: 100,
    });

    expect(clearEditorRunState(runningState)).toEqual({
      isRunning: false,
      status: 'idle',
      history: [],
    });
  });
});

describe('buildPromptDiffRows', () => {
  it('returns line-based added and removed rows for version inspection', () => {
    const rows = buildPromptDiffRows(
      ['# Task', 'Write a concise summary.', 'Return markdown bullets.'].join('\n'),
      ['# Task', 'Write a concise summary.', 'Return polished markdown bullets.', 'Add one title.'].join('\n')
    );

    expect(rows.map(row => ({
      type: row.type,
      leftText: row.leftText,
      rightText: row.rightText,
    }))).toEqual([
      { type: 'unchanged', leftText: '# Task', rightText: '# Task' },
      { type: 'unchanged', leftText: 'Write a concise summary.', rightText: 'Write a concise summary.' },
      { type: 'removed', leftText: 'Return markdown bullets.', rightText: '' },
      { type: 'added', leftText: '', rightText: 'Return polished markdown bullets.' },
      { type: 'added', leftText: '', rightText: 'Add one title.' },
    ]);
  });

  it('summarizes added and removed line counts', () => {
    const rows = buildPromptDiffRows('Alpha\nBeta', 'Alpha\nGamma');

    expect(summarizePromptDiffRows(rows)).toEqual({
      added: 1,
      removed: 1,
      changed: 2,
    });
  });
});
