import { LintError } from '../types';

export interface EditorWorkbenchSection {
  key: 'context' | 'task' | 'constraints' | 'output' | 'style';
  label: 'Context' | 'Task' | 'Constraints' | 'Output' | 'Style';
  lineNumber: number;
}

export interface LintSeveritySummary {
  critical: number;
  warning: number;
  suggestion: number;
  total: number;
}

export interface NormalizedLintRange {
  start: number;
  end: number;
  lineNumber: number;
  hasSelection: boolean;
}

export const DEFAULT_WORKBENCH_HEIGHT = 270;
export const MIN_WORKBENCH_HEIGHT = 220;
export const MAX_WORKBENCH_HEIGHT = 520;

const SECTION_PATTERNS: Array<{
  key: EditorWorkbenchSection['key'];
  label: EditorWorkbenchSection['label'];
  regex: RegExp;
}> = [
  { key: 'context', label: 'Context', regex: /^#\s*(Context|Role|Persona)/i },
  { key: 'task', label: 'Task', regex: /^#\s*(Task|Objective|Goal)/i },
  { key: 'constraints', label: 'Constraints', regex: /^#\s*(Constraints|Rules|Limitations)/i },
  { key: 'output', label: 'Output', regex: /^#\s*(Output|Format|Response)/i },
  { key: 'style', label: 'Style', regex: /^#\s*(Style|Tone|Magic)/i },
];

export const analyzePromptSections = (content: string): EditorWorkbenchSection[] => {
  return content.split('\n').flatMap((line, index) => {
    const match = SECTION_PATTERNS.find(section => section.regex.test(line));
    if (!match) return [];

    return [{
      key: match.key,
      label: match.label,
      lineNumber: index + 1,
    }];
  });
};

export const getLineNumberForCharIndex = (content: string, charIndex: number): number => {
  if (charIndex <= 0) return 1;
  return content.slice(0, charIndex).split('\n').length;
};

export const getActiveSectionLabel = (
  sections: Array<Pick<EditorWorkbenchSection, 'label' | 'lineNumber'>>,
  visibleLineNumber: number
): string => {
  const activeSection = [...sections]
    .reverse()
    .find(section => section.lineNumber <= visibleLineNumber);

  return activeSection?.label ?? 'Global';
};

export const summarizeLintErrors = (errors: LintError[]): LintSeveritySummary => {
  return errors.reduce<LintSeveritySummary>((summary, error) => {
    summary[error.severity] += 1;
    summary.total += 1;
    return summary;
  }, {
    critical: 0,
    warning: 0,
    suggestion: 0,
    total: 0,
  });
};

export const getNextPaletteIndex = (
  currentIndex: number,
  direction: 'next' | 'previous',
  itemCount: number
): number => {
  if (itemCount <= 0) return 0;
  if (direction === 'next') return (currentIndex + 1) % itemCount;
  return (currentIndex - 1 + itemCount) % itemCount;
};

export const normalizeLintRange = (
  content: string,
  range?: Pick<LintError, 'start' | 'end'>
): NormalizedLintRange => {
  if (!content.length || range === undefined) {
    return {
      start: 0,
      end: 0,
      lineNumber: 1,
      hasSelection: false,
    };
  }

  const lastIndex = Math.max(content.length - 1, 0);
  const clampedStart = Math.min(Math.max(range.start, 0), lastIndex);
  const requestedEnd = Math.min(Math.max(range.end, clampedStart), content.length);
  const end = requestedEnd > clampedStart ? requestedEnd : Math.min(clampedStart + 1, content.length);

  return {
    start: clampedStart,
    end,
    lineNumber: getLineNumberForCharIndex(content, clampedStart),
    hasSelection: end > clampedStart,
  };
};

export const clampWorkbenchHeight = (
  height: number,
  viewportHeight: number,
  defaultHeight = DEFAULT_WORKBENCH_HEIGHT
): number => {
  if (!Number.isFinite(height)) return defaultHeight;

  const boundedMax = Math.max(
    MIN_WORKBENCH_HEIGHT,
    Math.min(MAX_WORKBENCH_HEIGHT, Math.round(viewportHeight * 0.7))
  );

  return Math.min(Math.max(Math.round(height), MIN_WORKBENCH_HEIGHT), boundedMax);
};
