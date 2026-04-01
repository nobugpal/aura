import { describe, expect, it } from 'vitest';
import { LintError } from '../types';
import {
  analyzePromptSections,
  clampWorkbenchHeight,
  getActiveSectionLabel,
  getLineNumberForCharIndex,
  getNextPaletteIndex,
  normalizeLintRange,
  summarizeLintErrors,
} from '../services/editorWorkbench';

describe('analyzePromptSections', () => {
  it('extracts structured prompt sections with line numbers', () => {
    const content = [
      '# Context',
      'You are an expert.',
      '',
      '# Task',
      'Write a summary.',
      '# Output Format',
      'Markdown bullets.',
    ].join('\n');

    expect(analyzePromptSections(content)).toEqual([
      { key: 'context', label: 'Context', lineNumber: 1 },
      { key: 'task', label: 'Task', lineNumber: 4 },
      { key: 'output', label: 'Output', lineNumber: 6 },
    ]);
  });
});

describe('getLineNumberForCharIndex', () => {
  it('maps a lint range start back to a 1-based editor line', () => {
    const content = ['# Context', 'Alpha', 'Beta warning', 'Gamma'].join('\n');

    expect(getLineNumberForCharIndex(content, content.indexOf('Beta'))).toBe(3);
  });
});

describe('getActiveSectionLabel', () => {
  it('falls back to the nearest previous section for the visible line', () => {
    const sections = [
      { label: 'Context' as const, lineNumber: 1 },
      { label: 'Task' as const, lineNumber: 5 },
    ];

    expect(getActiveSectionLabel(sections, 6)).toBe('Task');
    expect(getActiveSectionLabel(sections, 2)).toBe('Context');
    expect(getActiveSectionLabel([], 1)).toBe('Global');
  });
});

describe('summarizeLintErrors', () => {
  it('counts lint severities for the inspector', () => {
    const errors: LintError[] = [
      { code: 'a', message: 'critical', severity: 'critical', start: 0, end: 1 },
      { code: 'b', message: 'warn', severity: 'warning', start: 1, end: 2 },
      { code: 'c', message: 'suggest', severity: 'suggestion', start: 2, end: 3 },
      { code: 'd', message: 'warn2', severity: 'warning', start: 3, end: 4 },
    ];

    expect(summarizeLintErrors(errors)).toEqual({
      critical: 1,
      warning: 2,
      suggestion: 1,
      total: 4,
    });
  });
});

describe('getNextPaletteIndex', () => {
  it('wraps safely and stays stable for empty result sets', () => {
    expect(getNextPaletteIndex(0, 'next', 0)).toBe(0);
    expect(getNextPaletteIndex(0, 'previous', 0)).toBe(0);
    expect(getNextPaletteIndex(0, 'next', 3)).toBe(1);
    expect(getNextPaletteIndex(0, 'previous', 3)).toBe(2);
  });
});

describe('normalizeLintRange', () => {
  it('keeps a valid lint range and reports its line number', () => {
    const content = ['# Context', 'Alpha', 'Beta warning', 'Gamma'].join('\n');
    const start = content.indexOf('Beta');
    const end = start + 'Beta'.length;

    expect(normalizeLintRange(content, { start, end })).toEqual({
      start,
      end,
      lineNumber: 3,
      hasSelection: true,
    });
  });

  it('clamps malformed ranges into a safe visible selection', () => {
    const content = 'Alpha';

    expect(normalizeLintRange(content, { start: 99, end: 2 })).toEqual({
      start: 4,
      end: 5,
      lineNumber: 1,
      hasSelection: true,
    });
  });

  it('falls back safely when no range is provided', () => {
    expect(normalizeLintRange('', undefined)).toEqual({
      start: 0,
      end: 0,
      lineNumber: 1,
      hasSelection: false,
    });
  });
});

describe('clampWorkbenchHeight', () => {
  it('keeps height within ergonomic bounds and falls back for invalid input', () => {
    expect(clampWorkbenchHeight(120, 1000)).toBe(220);
    expect(clampWorkbenchHeight(900, 600)).toBe(420);
    expect(clampWorkbenchHeight(Number.NaN, 900)).toBe(270);
  });
});
