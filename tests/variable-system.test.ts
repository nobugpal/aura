import { describe, expect, it } from 'vitest';
import {
  buildVariableValueMap,
  extractTemplateVariables,
  resolvePromptVariables,
  syncPromptVariables,
} from '../services/variableSystem';
import { PromptVariable } from '../types';

describe('extractTemplateVariables', () => {
  it('returns unique variable names in discovery order', () => {
    expect(
      extractTemplateVariables('Hello {{ audience }} and {{date}} with {{audience}} and {{ }}')
    ).toEqual(['audience', 'date']);
  });
});

describe('syncPromptVariables', () => {
  it('preserves saved defaults when variables are re-detected', () => {
    const existing: PromptVariable[] = [
      { name: 'name', defaultValue: 'Ada', source: 'detected' },
    ];

    expect(syncPromptVariables('Hi {{name}} from {{company}} on {{date}}', existing)).toEqual([
      { name: 'name', defaultValue: 'Ada', source: 'detected', type: 'text' },
      { name: 'company', defaultValue: '', source: 'detected', type: 'text' },
      { name: 'date', defaultValue: '', source: 'system', type: 'text' },
    ]);
  });
});

describe('resolvePromptVariables', () => {
  it('builds initial variable values from saved defaults', () => {
    expect(
      buildVariableValueMap('Hello {{name}} on {{date}}', [
        { name: 'name', defaultValue: 'Ada', source: 'detected' },
      ])
    ).toEqual({
      name: 'Ada',
      date: '',
    });
  });

  it('resolves provided, default, and system values into final content', async () => {
    const result = await resolvePromptVariables({
      content: 'Hello {{ name }} from {{company}} on {{date}} at {{time}} with {{clipboard}}',
      variables: [
        { name: 'name', defaultValue: 'Ada', source: 'detected' },
        { name: 'company', defaultValue: 'OpenAI', source: 'detected' },
        { name: 'date', defaultValue: '', source: 'system' },
        { name: 'time', defaultValue: '', source: 'system' },
        { name: 'clipboard', defaultValue: '', source: 'system' },
      ],
      values: {
        name: 'Grace',
      },
      clipboardText: 'snippet',
      now: new Date('2026-03-24T10:00:00Z'),
    });

    expect(result).toContain('Grace');
    expect(result).toContain('OpenAI');
    expect(result).toContain('snippet');
    expect(result).toContain(new Date('2026-03-24T10:00:00Z').toLocaleDateString());
    expect(result).toContain(new Date('2026-03-24T10:00:00Z').toLocaleTimeString());
    expect(result).not.toContain('{{');
  });
});
