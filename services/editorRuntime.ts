import { EditorRunHistoryEntry, EditorRunState, PromptVersion } from '../types';

export interface PromptDiffRow {
  type: 'unchanged' | 'added' | 'removed';
  leftLineNumber: number | null;
  rightLineNumber: number | null;
  leftText: string;
  rightText: string;
}

export interface PromptDiffSummary {
  added: number;
  removed: number;
  changed: number;
}

export const MAX_RUN_HISTORY = 12;
export const MAX_PROMPT_VERSIONS = 24;

const createLocalId = (prefix: string, timestamp: number) => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${timestamp}-${Math.random().toString(36).slice(2, 8)}`;
};

const getSafeHistory = (state?: EditorRunState): EditorRunHistoryEntry[] => state?.history ?? [];

export const startEditorRun = (
  state: EditorRunState | undefined,
  options: {
    runId: string;
    resolvedPrompt: string;
    modelName: string;
    startedAt: number;
  }
): EditorRunState => {
  const entry: EditorRunHistoryEntry = {
    id: options.runId,
    resolvedPrompt: options.resolvedPrompt,
    modelName: options.modelName,
    status: 'running',
    startedAt: options.startedAt,
  };

  return {
    ...state,
    activeRunId: options.runId,
    resolvedPrompt: options.resolvedPrompt,
    output: '',
    error: undefined,
    isRunning: true,
    status: 'running',
    modelName: options.modelName,
    updatedAt: options.startedAt,
    history: [entry, ...getSafeHistory(state)].slice(0, MAX_RUN_HISTORY),
  };
};

export const finishEditorRun = (
  state: EditorRunState | undefined,
  options: {
    runId: string;
    status: 'success' | 'error' | 'cancelled';
    finishedAt: number;
    output?: string;
    error?: string;
  }
): EditorRunState => {
  const previousState = state ?? { isRunning: false, history: [] };
  let matchedEntry: EditorRunHistoryEntry | undefined;

  const history = getSafeHistory(previousState).map(entry => {
    if (entry.id !== options.runId) return entry;

    matchedEntry = {
      ...entry,
      status: options.status,
      output: options.status === 'success' ? options.output ?? '' : '',
      error: options.status === 'error' ? options.error ?? 'Run failed.' : undefined,
      finishedAt: options.finishedAt,
      durationMs: Math.max(options.finishedAt - entry.startedAt, 0),
    };

    return matchedEntry;
  });

  if (!matchedEntry) {
    matchedEntry = {
      id: options.runId,
      resolvedPrompt: previousState.resolvedPrompt ?? '',
      modelName: previousState.modelName ?? 'Unknown Model',
      status: options.status,
      startedAt: options.finishedAt,
      finishedAt: options.finishedAt,
      durationMs: 0,
      output: options.status === 'success' ? options.output ?? '' : '',
      error: options.status === 'error' ? options.error ?? 'Run failed.' : undefined,
    };
    history.unshift(matchedEntry);
  }

  return {
    ...previousState,
    activeRunId: previousState.activeRunId === options.runId ? undefined : previousState.activeRunId,
    resolvedPrompt: matchedEntry.resolvedPrompt,
    output: options.status === 'success' ? options.output ?? '' : '',
    error: options.status === 'error' ? options.error ?? 'Run failed.' : undefined,
    isRunning: false,
    status: options.status,
    modelName: matchedEntry.modelName,
    updatedAt: options.finishedAt,
    history: history.slice(0, MAX_RUN_HISTORY),
  };
};

export const clearEditorRunState = (_state?: EditorRunState): EditorRunState => ({
  isRunning: false,
  status: 'idle',
  history: [],
});

export const buildPromptVersions = (
  versions: PromptVersion[] = [],
  content: string,
  timestamp: number
): PromptVersion[] => {
  const sortedVersions = [...versions].sort((a, b) => b.timestamp - a.timestamp);
  const latestVersion = sortedVersions[0];

  if (latestVersion?.content === content) {
    return sortedVersions;
  }

  return [{
    id: createLocalId('version', timestamp),
    content,
    timestamp,
  }, ...sortedVersions].slice(0, MAX_PROMPT_VERSIONS);
};

const splitContentLines = (content: string): string[] => {
  if (!content.length) return [];
  return content.replace(/\r\n/g, '\n').split('\n');
};

export const buildPromptDiffRows = (
  previousContent: string,
  currentContent: string
): PromptDiffRow[] => {
  const previousLines = splitContentLines(previousContent);
  const currentLines = splitContentLines(currentContent);
  const dp = Array.from({ length: previousLines.length + 1 }, () =>
    Array<number>(currentLines.length + 1).fill(0)
  );

  for (let i = previousLines.length - 1; i >= 0; i -= 1) {
    for (let j = currentLines.length - 1; j >= 0; j -= 1) {
      if (previousLines[i] === currentLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const rows: PromptDiffRow[] = [];
  let i = 0;
  let j = 0;
  let leftLineNumber = 1;
  let rightLineNumber = 1;

  while (i < previousLines.length && j < currentLines.length) {
    if (previousLines[i] === currentLines[j]) {
      rows.push({
        type: 'unchanged',
        leftLineNumber,
        rightLineNumber,
        leftText: previousLines[i],
        rightText: currentLines[j],
      });
      i += 1;
      j += 1;
      leftLineNumber += 1;
      rightLineNumber += 1;
      continue;
    }

    if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({
        type: 'removed',
        leftLineNumber,
        rightLineNumber: null,
        leftText: previousLines[i],
        rightText: '',
      });
      i += 1;
      leftLineNumber += 1;
      continue;
    }

    rows.push({
      type: 'added',
      leftLineNumber: null,
      rightLineNumber,
      leftText: '',
      rightText: currentLines[j],
    });
    j += 1;
    rightLineNumber += 1;
  }

  while (i < previousLines.length) {
    rows.push({
      type: 'removed',
      leftLineNumber,
      rightLineNumber: null,
      leftText: previousLines[i],
      rightText: '',
    });
    i += 1;
    leftLineNumber += 1;
  }

  while (j < currentLines.length) {
    rows.push({
      type: 'added',
      leftLineNumber: null,
      rightLineNumber,
      leftText: '',
      rightText: currentLines[j],
    });
    j += 1;
    rightLineNumber += 1;
  }

  return rows;
};

export const summarizePromptDiffRows = (rows: PromptDiffRow[]): PromptDiffSummary => {
  return rows.reduce<PromptDiffSummary>((summary, row) => {
    if (row.type === 'added') summary.added += 1;
    if (row.type === 'removed') summary.removed += 1;
    if (row.type !== 'unchanged') summary.changed += 1;
    return summary;
  }, {
    added: 0,
    removed: 0,
    changed: 0,
  });
};
