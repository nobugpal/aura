import React, { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Activity, Clipboard, Command, Maximize, Play, Save, Square, Trash } from './Icons';
import { getSettings } from '../services/llmService';
import { estimateTokens } from '../services/tokenService';
import { lintPrompt } from '../services/linterService';
import { resolvePromptVariables } from '../services/variableSystem';
import { EditorRunState, LintError, PromptVariable, PromptVersion, TokenMetrics } from '../types';
import { subscribeToModelSettingsUpdated } from '../services/runtimeEvents';
import { buildPromptDiffRows, summarizePromptDiffRows } from '../services/editorRuntime';
import {
  analyzePromptSections,
  clampWorkbenchHeight,
  DEFAULT_WORKBENCH_HEIGHT,
  getActiveSectionLabel,
  getLineNumberForCharIndex,
  normalizeLintRange,
  NormalizedLintRange,
  summarizeLintErrors,
} from '../services/editorWorkbench';

interface PrismEditorProps {
  title: string;
  content: string;
  onChange: (content: string) => void;
  onRename: (newTitle: string) => void;
  triggerHaptic: (pattern: number[]) => void;
  onUpdateVariable: (name: string, patch: Partial<PromptVariable>) => void;
  onAddToArsenal: (text: string) => void;
  onImport: () => void;
  onExport: () => void;
  variables: PromptVariable[];
  versions: PromptVersion[];
  onRun: () => void;
  onCancelRun: () => void;
  onSave: () => void;
  onClearRunState: () => void;
  onNotify: (message: string, type?: 'success' | 'warning' | 'info') => void;
  isZenMode: boolean;
  onToggleZen: () => void;
  runState: EditorRunState;
}

const FONT_SIZE = 14;
const LINE_HEIGHT = 24;
const EDITOR_FONT = '"JetBrains Mono", "Fira Code", monospace';

const SECTIONS = [
  { key: 'context', regex: /^#\s*(Context|Role|Persona)/i, color: '#3b82f6', label: 'Context' },
  { key: 'task', regex: /^#\s*(Task|Objective|Goal)/i, color: '#10b981', label: 'Task' },
  { key: 'constraints', regex: /^#\s*(Constraints|Rules|Limitations)/i, color: '#f97316', label: 'Constraints' },
  { key: 'output', regex: /^#\s*(Output|Format|Response)/i, color: '#a855f7', label: 'Output' },
  { key: 'style', regex: /^#\s*(Style|Tone|Magic)/i, color: '#ec4899', label: 'Style' },
];

const WORKBENCH_TABS = [
  { id: 'inspector', label: 'Inspector' },
  { id: 'preview', label: 'Preview' },
  { id: 'versions', label: 'Versions' },
  { id: 'output', label: 'Output' },
] as const;

const WORKBENCH_HEIGHT_STORAGE_KEY = 'aura_workbench_height';
const HIGHLIGHT_FLASH_MS = 1600;
const VARIABLE_TYPE_OPTIONS: Array<{ value: NonNullable<PromptVariable['type']>; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'long-text', label: 'Long Text' },
  { value: 'number', label: 'Number' },
  { value: 'boolean', label: 'Boolean' },
];

type WorkbenchTab = typeof WORKBENCH_TABS[number]['id'];

const HighlighterLayer = React.memo(({
  content,
  focusSectionIndex,
  highlightRange,
}: {
  content: string;
  focusSectionIndex: number | null;
  highlightRange: Pick<NormalizedLintRange, 'start' | 'end'> | null;
}) => {
  const lines = content.split('\n');
  let currentSectionIdx = -1;
  let lineStart = 0;

  const renderHighlightedText = (
    text: string,
    keyPrefix: string,
    className: string,
    globalStart: number,
    style?: React.CSSProperties
  ) => {
    if (
      !highlightRange ||
      text.length === 0 ||
      highlightRange.end <= globalStart ||
      highlightRange.start >= globalStart + text.length
    ) {
      return <span key={keyPrefix} className={className} style={style}>{text}</span>;
    }

    const overlapStart = Math.max(highlightRange.start - globalStart, 0);
    const overlapEnd = Math.min(highlightRange.end - globalStart, text.length);
    const parts: React.ReactNode[] = [];

    if (overlapStart > 0) {
      parts.push(
        <span key={`${keyPrefix}-before`} className={className} style={style}>
          {text.slice(0, overlapStart)}
        </span>
      );
    }

    if (overlapEnd > overlapStart) {
      parts.push(
        <span
          key={`${keyPrefix}-active`}
          className={`${className} rounded-sm bg-neon-blue/20 shadow-[0_0_0_1px_rgba(0,234,255,0.18)]`}
          style={style}
        >
          {text.slice(overlapStart, overlapEnd)}
        </span>
      );
    }

    if (overlapEnd < text.length) {
      parts.push(
        <span key={`${keyPrefix}-after`} className={className} style={style}>
          {text.slice(overlapEnd)}
        </span>
      );
    }

    return <React.Fragment key={keyPrefix}>{parts}</React.Fragment>;
  };

  return (
    <>
      {lines.map((line, index) => {
        const currentLineStart = lineStart;
        lineStart += line.length + 1;
        const section = SECTIONS.find(item => item.regex.test(line));
        if (section) currentSectionIdx += 1;

        const isDimmed = focusSectionIndex !== null && focusSectionIndex !== currentSectionIdx;
        let contentNode: React.ReactNode = renderHighlightedText(
          line,
          `${index}-empty`,
          'text-gray-400',
          currentLineStart
        );

        if (section) {
          contentNode = renderHighlightedText(
            line,
            `${index}-section`,
            'font-normal',
            currentLineStart,
            { color: section.color }
          );
        } else if (line.trim().startsWith('//')) {
          contentNode = renderHighlightedText(
            line,
            `${index}-comment`,
            'text-gray-600 italic',
            currentLineStart
          );
        } else {
          const parts = line.split(/(\{\{.*?\}\}|\*\*.*?\*\*|`.*?`)/g);
          if (parts.length > 1) {
            let partStart = currentLineStart;
            contentNode = parts.map((part, partIndex) => {
              const nextPartStart = partStart;
              partStart += part.length;

              if (part.startsWith('{{') && part.endsWith('}}')) {
                return renderHighlightedText(
                  part,
                  `${index}-${partIndex}`,
                  'bg-neon-blue/10 text-neon-blue',
                  nextPartStart
                );
              }

              if (part.startsWith('**') && part.endsWith('**')) {
                return renderHighlightedText(
                  part,
                  `${index}-${partIndex}`,
                  'font-normal text-neon-purple',
                  nextPartStart
                );
              }

              if (part.startsWith('`') && part.endsWith('`')) {
                return renderHighlightedText(
                  part,
                  `${index}-${partIndex}`,
                  'bg-white/5 text-orange-300',
                  nextPartStart
                );
              }

              return renderHighlightedText(
                part,
                `${index}-${partIndex}`,
                'text-gray-300',
                nextPartStart
              );
            });
          } else {
            contentNode = renderHighlightedText(
              line,
              `${index}-plain`,
              'text-gray-300',
              currentLineStart
            );
          }
        }

        return (
          <div
            key={index}
            className={`relative w-full break-words whitespace-pre-wrap transition-opacity duration-300 ${
              isDimmed ? 'opacity-10' : 'opacity-100'
            }`}
            style={{
              minHeight: `${LINE_HEIGHT}px`,
              lineHeight: `${LINE_HEIGHT}px`,
              paddingLeft: '24px',
              paddingRight: '24px',
            }}
          >
            {line.length === 0 ? <br className="select-none" /> : contentNode}
          </div>
        );
      })}
    </>
  );
});

const StructureMinimap = ({
  lines,
  scrollPercent,
  onScrollTo,
  onFocusSection,
}: {
  lines: string[];
  scrollPercent: number;
  onScrollTo: (percent: number) => void;
  onFocusSection: (sectionIndex: number) => void;
}) => {
  const blocks = useMemo(() => {
    const nextBlocks: Array<{
      start: number;
      height: number;
      color: string;
      sectionIndex: number;
    }> = [];

    let currentBlock: { start: number; height: number; color: string; sectionIndex: number } | null = null;
    let sectionIndex = -1;

    lines.forEach((line, lineIndex) => {
      const section = SECTIONS.find(item => item.regex.test(line));
      if (section) {
        sectionIndex += 1;
        if (currentBlock) nextBlocks.push(currentBlock);
        currentBlock = {
          start: lineIndex,
          height: 1,
          color: section.color,
          sectionIndex,
        };
        return;
      }

      if (currentBlock) currentBlock.height += 1;
    });

    if (currentBlock) nextBlocks.push(currentBlock);
    return nextBlocks;
  }, [lines]);

  const totalLines = lines.length || 1;

  return (
    <div className="relative hidden h-full w-16 shrink-0 overflow-hidden border-l border-white/5 bg-[#131315] select-none md:block">
      {blocks.map((block, index) => (
        <div
          key={index}
          className="absolute w-full cursor-pointer opacity-60 transition-opacity hover:opacity-100"
          style={{
            top: `${(block.start / totalLines) * 100}%`,
            height: `${(block.height / totalLines) * 100}%`,
          }}
          onClick={() => onScrollTo(block.start / totalLines)}
          onDoubleClick={() => onFocusSection(block.sectionIndex)}
        >
          <div className="absolute bottom-0 left-0 top-0 w-1" style={{ background: block.color }} />
          <div className="h-full w-full opacity-10" style={{ background: block.color }} />
        </div>
      ))}

      <div
        className="pointer-events-none absolute w-full border-y border-white/10 bg-white/5 transition-all duration-100"
        style={{ top: `${scrollPercent * 100}%`, height: '15%' }}
      />
    </div>
  );
};

const SYSTEM_VARIABLE_INSERTS = ['date', 'time', 'clipboard'];

export const PrismEditor: React.FC<PrismEditorProps> = ({
  title,
  content,
  onChange,
  onRename,
  onUpdateVariable,
  variables,
  versions,
  onRun,
  onCancelRun,
  onSave,
  onClearRunState,
  onNotify,
  isZenMode,
  onToggleZen,
  runState,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editorScrollRef = useRef<HTMLDivElement>(null);
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState(title);
  const [tokens, setTokens] = useState<TokenMetrics>({ count: 0, estimatedCost: 0, utilization: 0 });
  const [lintErrors, setLintErrors] = useState<LintError[]>([]);
  const [currentModel, setCurrentModel] = useState('gemini-3-flash-preview');
  const [focusSectionIndex, setFocusSectionIndex] = useState<number | null>(null);
  const [scrollPercent, setScrollPercent] = useState(0);
  const [activeBreadcrumb, setActiveBreadcrumb] = useState('Global');
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('inspector');
  const [previewContent, setPreviewContent] = useState('');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [activeHighlightRange, setActiveHighlightRange] = useState<Pick<NormalizedLintRange, 'start' | 'end'> | null>(null);
  const [selectedVariableName, setSelectedVariableName] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [workbenchHeight, setWorkbenchHeight] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_WORKBENCH_HEIGHT;

    const savedValue = window.localStorage.getItem(WORKBENCH_HEIGHT_STORAGE_KEY);
    const savedHeight = savedValue === null ? DEFAULT_WORKBENCH_HEIGHT : Number(savedValue);
    return clampWorkbenchHeight(savedHeight, window.innerHeight);
  });
  const [isResizingWorkbench, setIsResizingWorkbench] = useState(false);

  const variableNames = useMemo(() => variables.map(variable => variable.name), [variables]);
  const lines = useMemo(() => content.split('\n'), [content]);
  const sections = useMemo(() => analyzePromptSections(content), [content]);
  const lintSummary = useMemo(() => summarizeLintErrors(lintErrors), [lintErrors]);
  const selectedVariable = useMemo(() => {
    if (!variables.length) return null;
    return variables.find(variable => variable.name === selectedVariableName) ?? variables[0];
  }, [selectedVariableName, variables]);
  const selectedVersion = useMemo(() => {
    if (!versions.length) return null;
    return versions.find(version => version.id === selectedVersionId) ?? versions[0];
  }, [selectedVersionId, versions]);
  const versionDiffRows = useMemo(() => {
    if (!selectedVersion) return [];
    return buildPromptDiffRows(selectedVersion.content, content);
  }, [content, selectedVersion]);
  const versionDiffSummary = useMemo(() => summarizePromptDiffRows(versionDiffRows), [versionDiffRows]);
  const selectedHistoryEntry = useMemo(() => {
    const history = runState.history ?? [];
    if (!history.length) return null;
    return history.find(entry => entry.id === selectedRunId) ?? history[0];
  }, [runState.history, selectedRunId]);
  const systemVariableCount = useMemo(() => variables.filter(variable => variable.source === 'system').length, [variables]);
  const editableVariableCount = variables.length - systemVariableCount;

  const syncCurrentModel = useEffectEvent(async () => {
    const settings = await getSettings();
    setCurrentModel(settings.modelName);
  });

  useEffect(() => {
    setTempTitle(title);
  }, [title]);

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    void syncCurrentModel();

    return subscribeToModelSettingsUpdated(() => {
      void syncCurrentModel();
    });
  }, [syncCurrentModel]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setTokens(estimateTokens(content, currentModel));
      setLintErrors(lintPrompt(content, variableNames));
    }, 800);

    return () => clearTimeout(timer);
  }, [content, currentModel, variableNames]);

  useEffect(() => {
    let isCancelled = false;

    if (!content.trim()) {
      setPreviewContent('');
      setIsPreviewLoading(false);
      return () => {
        isCancelled = true;
      };
    }

    setIsPreviewLoading(true);

    resolvePromptVariables({
      content,
      variables,
    }).then(resolvedContent => {
      if (isCancelled) return;
      setPreviewContent(resolvedContent);
    }).catch(() => {
      if (isCancelled) return;
      setPreviewContent('');
    }).finally(() => {
      if (isCancelled) return;
      setIsPreviewLoading(false);
    });

    return () => {
      isCancelled = true;
    };
  }, [content, variables]);

  useEffect(() => {
    setActiveBreadcrumb(getActiveSectionLabel(sections, 1));
  }, [sections]);

  useEffect(() => {
    if (!variables.length) {
      setSelectedVariableName(null);
      return;
    }

    if (!selectedVariableName || !variables.some(variable => variable.name === selectedVariableName)) {
      setSelectedVariableName(variables[0].name);
    }
  }, [selectedVariableName, variables]);

  useEffect(() => {
    if (!versions.length) {
      setSelectedVersionId(null);
      return;
    }

    if (!selectedVersionId || !versions.some(version => version.id === selectedVersionId)) {
      setSelectedVersionId(versions[0].id);
    }
  }, [selectedVersionId, versions]);

  useEffect(() => {
    setSelectedRunId(runState.history?.[0]?.id ?? null);
  }, [runState.history, runState.updatedAt]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(WORKBENCH_HEIGHT_STORAGE_KEY, String(workbenchHeight));
  }, [workbenchHeight]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleResize = () => {
      setWorkbenchHeight(current => clampWorkbenchHeight(current, window.innerHeight));
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const resizeWorkbench = useEffectEvent((clientY: number) => {
    if (!rootRef.current) return;
    const bounds = rootRef.current.getBoundingClientRect();
    const nextHeight = bounds.bottom - clientY;
    setWorkbenchHeight(clampWorkbenchHeight(nextHeight, window.innerHeight));
  });

  useEffect(() => {
    if (!isResizingWorkbench) return;

    const handlePointerMove = (event: PointerEvent) => {
      resizeWorkbench(event.clientY);
    };

    const handlePointerUp = () => {
      setIsResizingWorkbench(false);
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isResizingWorkbench, resizeWorkbench]);

  useEffect(() => {
    if (runState.isRunning || (runState.history?.length ?? 0) > 0 || runState.output || runState.error) {
      setWorkbenchTab('output');
    }
  }, [runState.error, runState.history, runState.isRunning, runState.output, runState.updatedAt]);

  useLayoutEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
  }, [content]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isCmdOrCtrl = event.metaKey || event.ctrlKey;

    if (isCmdOrCtrl && event.key === 's') {
      event.preventDefault();
      onSave();
      return;
    }

    if (isCmdOrCtrl && event.key === 'Enter') {
      event.preventDefault();
      if (runState.isRunning) onCancelRun();
      else onRun();
      return;
    }
  };

  const handleSave = () => {
    onSave();
  };

  const handleRun = () => {
    setWorkbenchTab('output');
    onRun();
  };

  const handleCancelRun = () => {
    setWorkbenchTab('output');
    onCancelRun();
  };

  const handleScroll = () => {
    if (!editorScrollRef.current) return;

    const { scrollTop, scrollHeight, clientHeight } = editorScrollRef.current;
    const nextScrollPercent = scrollHeight <= clientHeight ? 0 : scrollTop / (scrollHeight - clientHeight);
    const visibleLineNumber = Math.floor(scrollTop / LINE_HEIGHT) + 1;

    setScrollPercent(nextScrollPercent);
    setActiveBreadcrumb(getActiveSectionLabel(sections, visibleLineNumber));
  };

  const handleScrollToPercent = (percent: number) => {
    if (!editorScrollRef.current) return;

    const { scrollHeight, clientHeight } = editorScrollRef.current;
    editorScrollRef.current.scrollTop = percent * Math.max(scrollHeight - clientHeight, 0);
  };

  const handleScrollToLine = (lineNumber: number) => {
    if (!editorScrollRef.current) return;
    editorScrollRef.current.scrollTop = Math.max((lineNumber - 1) * LINE_HEIGHT, 0);
  };

  const handleInsertVariableToken = (name: string) => {
    const token = `{{${name}}}`;
    const textarea = textareaRef.current;

    if (!textarea) {
      const spacer = content && !content.endsWith('\n') ? '\n' : '';
      onChange(`${content}${spacer}${token}`);
      return;
    }

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? content.length;
    const nextContent = `${content.slice(0, start)}${token}${content.slice(end)}`;
    onChange(nextContent);

    requestAnimationFrame(() => {
      textarea.focus();
      const cursor = start + token.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  };

  const handleConfirmRename = () => {
    onRename(tempTitle);
    setIsEditingTitle(false);
  };

  const flashLintRange = (range: NormalizedLintRange) => {
    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    setActiveHighlightRange(range.hasSelection ? { start: range.start, end: range.end } : null);
    highlightTimeoutRef.current = setTimeout(() => {
      setActiveHighlightRange(null);
    }, HIGHLIGHT_FLASH_MS);
  };

  const handleSelectLintError = (error: LintError) => {
    const normalizedRange = normalizeLintRange(content, error);
    handleScrollToLine(normalizedRange.lineNumber);
    flashLintRange(normalizedRange);

    if (!textareaRef.current || !normalizedRange.hasSelection) return;

    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(normalizedRange.start, normalizedRange.end);
    });
  };

  const copyToClipboard = async (text: string | undefined, successMessage: string) => {
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      onNotify(successMessage, 'info');
    } catch {
      onNotify('Clipboard unavailable in this environment.', 'warning');
    }
  };

  const handleWorkbenchResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsResizingWorkbench(true);
    resizeWorkbench(event.clientY);
  };

  const outputCopyText = selectedHistoryEntry?.output || selectedHistoryEntry?.error || '';
  const promptCopyText = selectedHistoryEntry?.resolvedPrompt;
  const activeRunStatus = selectedHistoryEntry?.status ?? runState.status ?? 'idle';
  const activeRunModel = selectedHistoryEntry?.modelName ?? runState.modelName ?? currentModel;
  const activeRunTimestamp = selectedHistoryEntry?.finishedAt ?? selectedHistoryEntry?.startedAt;
  const activeRunDuration = selectedHistoryEntry?.durationMs;
  const hasRuntimeContent = Boolean((runState.history?.length ?? 0) > 0 || runState.output || runState.error || runState.resolvedPrompt || runState.isRunning);
  const canClearRuntime = hasRuntimeContent && !runState.isRunning;
  const formatRuntimeTimestamp = (timestamp?: number) => {
    if (!timestamp) return 'Just now';
    return new Date(timestamp).toLocaleString();
  };

  return (
    <div ref={rootRef} className="relative flex h-full flex-col bg-[#1e1e24] font-mono text-sm">
      <div className="z-50 flex h-12 shrink-0 items-center justify-between border-b border-white/5 bg-[#1e1e24]/80 px-4 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <button
            onClick={runState.isRunning ? handleCancelRun : handleRun}
            className={`flex items-center gap-2 rounded-md border px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-all ${
              runState.isRunning
                ? 'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500 hover:text-white'
                : 'border-green-500/30 bg-green-600/20 text-green-400 hover:bg-green-500 hover:text-white'
            }`}
          >
            {runState.isRunning ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
            {runState.isRunning ? 'Cancel' : 'Run'}
          </button>
          <button
            onClick={handleSave}
            className="flex items-center gap-2 rounded-md border border-neon-purple/30 bg-neon-purple/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neon-purple transition-all hover:bg-neon-purple hover:text-white"
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </button>
          <div className="mx-2 h-4 w-px bg-white/10" />
          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/30 p-1">
            {WORKBENCH_TABS.map(tab => (
              <button
                key={tab.id}
                onClick={() => setWorkbenchTab(tab.id)}
                className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] transition-colors ${
                  workbenchTab === tab.id
                    ? 'bg-neon-blue/15 text-neon-blue'
                    : 'text-gray-500 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col items-center">
          {isEditingTitle ? (
            <input
              value={tempTitle}
              onChange={event => setTempTitle(event.target.value)}
              onBlur={handleConfirmRename}
              onKeyDown={event => event.key === 'Enter' && handleConfirmRename()}
              autoFocus
              className="rounded border border-neon-blue bg-black/40 px-2 py-0.5 text-center text-xs font-bold text-white"
            />
          ) : (
            <h2
              onDoubleClick={() => setIsEditingTitle(true)}
              className="max-w-[220px] truncate rounded px-2 py-1 text-xs font-bold text-gray-400 hover:bg-white/5 hover:text-white"
            >
              {title}
            </h2>
          )}
        </div>

        <div className="flex items-center gap-4 text-[10px] font-mono text-gray-500">
          <div className="flex items-center gap-1.5 border-l border-white/10 pl-4">
            <Command className="h-3 w-3" />
            <span className="max-w-[150px] truncate text-neon-blue">{currentModel}</span>
          </div>
          <div className="flex items-center gap-1.5 border-l border-white/10 pl-4">
            <Activity className="h-3 w-3" />
            <span>{tokens.count.toLocaleString()} Tok</span>
          </div>
          <div className="flex items-center gap-1.5 border-l border-white/10 pl-4">
            <span className="font-bold text-neon-blue">{content.length.toLocaleString()}</span>
            <span>Chars</span>
          </div>
          <button
            onClick={onToggleZen}
            className={`rounded p-1.5 transition-colors hover:bg-white/10 ${isZenMode ? 'text-neon-blue' : ''}`}
          >
            <Maximize className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="sticky top-0 z-40 flex items-center gap-2 border-b border-white/5 bg-[#18181b] px-4 py-1 text-[10px] font-mono text-gray-500">
        <span className="transition-colors hover:text-white">Library</span>
        <span className="opacity-30">/</span>
        <span className="transition-colors hover:text-white">Editor</span>
        <span className="opacity-30">/</span>
        <button
          onClick={() => {
            const activeSection = sections.find(section => section.label === activeBreadcrumb);
            if (activeSection) handleScrollToLine(activeSection.lineNumber);
          }}
          className="rounded bg-neon-blue/10 px-2 py-0.5 font-bold text-neon-blue transition-colors hover:bg-neon-blue/20"
        >
          {activeBreadcrumb || 'Global'}
        </button>
      </div>

      <div className="shrink-0 border-b border-white/5 bg-[#17181f]/90 px-4 py-2 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="shrink-0 text-[10px] uppercase tracking-[0.28em] text-gray-500">
            Variables
          </div>
          <div className="no-scrollbar flex-1 overflow-x-auto">
            <div className="flex min-w-max items-center gap-2 pr-4">
              {variables.length === 0 && (
                <div className="text-[10px] text-gray-600">
                  Type <span className="text-neon-blue">{'{{name}}'}</span> to create a reusable variable.
                </div>
              )}
              {variables.map(variable => {
                const isSystemVariable = variable.source === 'system';
                return (
                  <button
                    key={variable.name}
                    onClick={() => {
                      setSelectedVariableName(variable.name);
                      setWorkbenchTab('inspector');
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 transition-colors ${
                      selectedVariable?.name === variable.name
                        ? 'border-neon-blue/30 bg-neon-blue/10'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${
                      isSystemVariable ? 'text-amber-300' : 'text-neon-blue'
                    }`}>
                      {variable.label?.trim() || variable.name}
                    </span>
                    <span className="rounded-full border border-white/10 bg-black/20 px-2 py-0.5 text-[9px] uppercase tracking-[0.18em] text-gray-500">
                      {variable.type ?? 'text'}
                    </span>
                    <span className="text-[10px] text-gray-500">
                      {isSystemVariable ? 'Auto' : (variable.defaultValue ?? '').trim() ? 'Configured' : 'Optional'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {SYSTEM_VARIABLE_INSERTS.map(name => (
              <button
                key={name}
                onClick={() => handleInsertVariableToken(name)}
                className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400 transition-colors hover:border-neon-blue/40 hover:text-neon-blue"
              >
                + {name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="relative flex flex-1 overflow-hidden">
          <div
            ref={editorScrollRef}
            onScroll={handleScroll}
            className="relative flex flex-1 overflow-y-auto bg-transparent custom-scrollbar"
          >
            <div className="w-12 shrink-0 border-r border-white/5 pt-6 text-center opacity-40 select-none">
              {lines.map((_, index) => (
                <div key={index} className="text-[10px]" style={{ height: LINE_HEIGHT }}>
                  {index + 1}
                </div>
              ))}
            </div>

            <div className="relative flex-1 pb-40 pt-6">
              <div
                className="pointer-events-none absolute left-0 top-6 z-0 w-full"
                style={{ fontFamily: EDITOR_FONT, fontSize: FONT_SIZE }}
              >
                <HighlighterLayer
                  content={content}
                  focusSectionIndex={focusSectionIndex}
                  highlightRange={activeHighlightRange}
                />
              </div>
              <textarea
                ref={textareaRef}
                value={content}
                onChange={event => onChange(event.target.value)}
                onKeyDown={handleKeyDown}
                spellCheck={false}
                className="relative z-10 w-full resize-none bg-transparent text-transparent caret-white focus:outline-none selection:bg-neon-purple/30"
                style={{
                  fontFamily: EDITOR_FONT,
                  fontSize: FONT_SIZE,
                  lineHeight: `${LINE_HEIGHT}px`,
                  padding: '0 24px',
                  minHeight: '100%',
                  whiteSpace: 'pre-wrap',
                }}
              />
            </div>
          </div>

          <StructureMinimap
            lines={lines}
            scrollPercent={scrollPercent}
            onScrollTo={handleScrollToPercent}
            onFocusSection={sectionIndex => setFocusSectionIndex(current => current === sectionIndex ? null : sectionIndex)}
          />
        </div>

        <div
          onPointerDown={handleWorkbenchResizeStart}
          className={`group flex h-3 shrink-0 items-center justify-center border-t border-white/5 bg-[#11131a] transition-colors ${
            isResizingWorkbench ? 'bg-neon-blue/10' : 'hover:bg-white/[0.03]'
          } cursor-row-resize`}
        >
          <div className={`h-1 w-16 rounded-full transition-colors ${
            isResizingWorkbench ? 'bg-neon-blue/70' : 'bg-white/10 group-hover:bg-white/20'
          }`} />
        </div>

        <div
          className="flex shrink-0 flex-col border-t border-white/5 bg-[#13141b]/95 backdrop-blur-xl"
          style={{ height: workbenchHeight }}
        >
          <div className="flex h-11 items-center justify-between border-b border-white/5 px-4">
            <div className="text-[10px] uppercase tracking-[0.28em] text-gray-500">
              Workbench
            </div>
            <div className="flex items-center gap-2 text-[10px]">
              <div className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-gray-400">
                {sections.length} Sections
              </div>
              <div className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-gray-400">
                {variables.length} Variables
              </div>
              <div className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-gray-400">
                {versions.length} Versions
              </div>
              <div className={`rounded-full border px-2.5 py-1 ${
                lintSummary.total > 0
                  ? 'border-orange-500/20 bg-orange-500/10 text-orange-300'
                  : 'border-green-500/20 bg-green-500/10 text-green-300'
              }`}>
                {lintSummary.total} Issues
              </div>
            </div>
          </div>

          {workbenchTab === 'inspector' && (
            <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)]">
              <div className="overflow-y-auto border-r border-white/5 p-4 custom-scrollbar">
                <div className="mb-3 text-[10px] uppercase tracking-[0.22em] text-gray-500">Structure</div>
                <div className="space-y-2">
                  {sections.length === 0 && (
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-gray-500">
                      Add Markdown headers like `# Context` and `# Task` to unlock structure navigation.
                    </div>
                  )}
                  {sections.map(section => (
                    <button
                      key={`${section.key}-${section.lineNumber}`}
                      onClick={() => handleScrollToLine(section.lineNumber)}
                      className={`w-full rounded-xl border px-3 py-3 text-left transition-colors ${
                        activeBreadcrumb === section.label
                          ? 'border-neon-blue/30 bg-neon-blue/10'
                          : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">{section.label}</div>
                      <div className="mt-1 text-[10px] font-mono text-gray-500">Line {section.lineNumber}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-y-auto p-4 custom-scrollbar">
                <div className="space-y-4">
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <div className="text-[10px] uppercase tracking-[0.22em] text-gray-500">Variables</div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <div className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-gray-400">
                          {editableVariableCount} Editable
                        </div>
                        <div className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-gray-400">
                          {systemVariableCount} System
                        </div>
                      </div>
                    </div>
                    <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
                      {variables.length === 0 && (
                        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-gray-500">
                          No detected variables yet.
                        </div>
                      )}
                      {variables.length > 0 && (
                        <>
                          <div className="space-y-2">
                            {variables.map(variable => {
                              const isSelected = selectedVariable?.name === variable.name;
                              return (
                                <button
                                  key={variable.name}
                                  onClick={() => setSelectedVariableName(variable.name)}
                                  className={`w-full rounded-2xl border px-3 py-3 text-left transition-colors ${
                                    isSelected
                                      ? 'border-neon-blue/30 bg-neon-blue/10'
                                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <div className={`text-[10px] font-bold uppercase tracking-wider ${
                                      variable.source === 'system' ? 'text-amber-300' : 'text-neon-blue'
                                    }`}>
                                      {variable.label?.trim() || variable.name}
                                    </div>
                                    <div className="rounded-full border border-white/10 bg-black/20 px-2 py-0.5 text-[9px] uppercase tracking-[0.18em] text-gray-500">
                                      {variable.type ?? 'text'}
                                    </div>
                                  </div>
                                  <div className="mt-2 text-[10px] text-gray-500">
                                    {variable.source === 'system'
                                      ? 'Auto-resolved by system'
                                      : (variable.placeholder || variable.defaultValue || 'No metadata yet')}
                                  </div>
                                </button>
                              );
                            })}
                          </div>

                          {selectedVariable && (
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                              <div className="flex items-center justify-between gap-4">
                                <div>
                                  <div className={`text-[10px] font-bold uppercase tracking-[0.22em] ${
                                    selectedVariable.source === 'system' ? 'text-amber-300' : 'text-neon-blue'
                                  }`}>
                                    {selectedVariable.name}
                                  </div>
                                  <div className="mt-2 text-xs text-gray-400">
                                    {selectedVariable.source === 'system'
                                      ? 'System variable values are resolved automatically during execution.'
                                      : 'Shape each variable into a cleaner, more intentional prompt input.'}
                                  </div>
                                </div>
                                <div className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] text-gray-500">
                                  {selectedVariable.source === 'system' ? 'System' : 'Editable'}
                                </div>
                              </div>

                              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                                <label className="space-y-2">
                                  <span className="text-[10px] uppercase tracking-[0.18em] text-gray-500">Type</span>
                                  <select
                                    value={selectedVariable.type ?? 'text'}
                                    disabled={selectedVariable.source === 'system'}
                                    onChange={event => onUpdateVariable(selectedVariable.name, {
                                      type: event.target.value as NonNullable<PromptVariable['type']>
                                    })}
                                    className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-gray-200 outline-none transition-colors focus:border-neon-blue/40 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {VARIABLE_TYPE_OPTIONS.map(option => (
                                      <option key={option.value} value={option.value}>
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label className="space-y-2">
                                  <span className="text-[10px] uppercase tracking-[0.18em] text-gray-500">Label</span>
                                  <input
                                    value={selectedVariable.label ?? ''}
                                    disabled={selectedVariable.source === 'system'}
                                    onChange={event => onUpdateVariable(selectedVariable.name, { label: event.target.value })}
                                    placeholder="Visible label"
                                    className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-gray-200 placeholder:text-gray-600 outline-none transition-colors focus:border-neon-blue/40 disabled:cursor-not-allowed disabled:opacity-50"
                                  />
                                </label>

                                <label className="space-y-2">
                                  <span className="text-[10px] uppercase tracking-[0.18em] text-gray-500">Placeholder</span>
                                  <input
                                    value={selectedVariable.placeholder ?? ''}
                                    disabled={selectedVariable.source === 'system'}
                                    onChange={event => onUpdateVariable(selectedVariable.name, { placeholder: event.target.value })}
                                    placeholder="Input hint"
                                    className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-gray-200 placeholder:text-gray-600 outline-none transition-colors focus:border-neon-blue/40 disabled:cursor-not-allowed disabled:opacity-50"
                                  />
                                </label>

                                <label className="space-y-2">
                                  <span className="text-[10px] uppercase tracking-[0.18em] text-gray-500">Description</span>
                                  <input
                                    value={selectedVariable.description ?? ''}
                                    disabled={selectedVariable.source === 'system'}
                                    onChange={event => onUpdateVariable(selectedVariable.name, { description: event.target.value })}
                                    placeholder="What this variable controls"
                                    className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-gray-200 placeholder:text-gray-600 outline-none transition-colors focus:border-neon-blue/40 disabled:cursor-not-allowed disabled:opacity-50"
                                  />
                                </label>
                              </div>

                              <div className="mt-4 space-y-2">
                                <div className="text-[10px] uppercase tracking-[0.18em] text-gray-500">Default Value</div>
                                {selectedVariable.source === 'system' ? (
                                  <div className="rounded-xl border border-amber-400/15 bg-amber-400/10 px-4 py-3 text-xs text-amber-200">
                                    System variables do not need manual defaults.
                                  </div>
                                ) : selectedVariable.type === 'long-text' ? (
                                  <textarea
                                    value={selectedVariable.defaultValue ?? ''}
                                    onChange={event => onUpdateVariable(selectedVariable.name, { defaultValue: event.target.value })}
                                    placeholder={selectedVariable.placeholder || 'Default long text'}
                                    className="h-28 w-full resize-none rounded-2xl border border-white/10 bg-black/20 px-3 py-3 text-xs text-gray-200 placeholder:text-gray-600 outline-none transition-colors focus:border-neon-blue/40"
                                  />
                                ) : selectedVariable.type === 'boolean' ? (
                                  <div className="flex items-center gap-2">
                                    {[
                                      { label: 'True', value: 'true' },
                                      { label: 'False', value: 'false' },
                                      { label: 'Unset', value: '' },
                                    ].map(option => (
                                      <button
                                        key={option.label}
                                        onClick={() => onUpdateVariable(selectedVariable.name, { defaultValue: option.value })}
                                        className={`rounded-full border px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] transition-colors ${
                                          (selectedVariable.defaultValue ?? '') === option.value
                                            ? 'border-neon-blue/30 bg-neon-blue/10 text-neon-blue'
                                            : 'border-white/10 bg-white/[0.03] text-gray-400 hover:text-white'
                                        }`}
                                      >
                                        {option.label}
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <input
                                    type={selectedVariable.type === 'number' ? 'number' : 'text'}
                                    value={selectedVariable.defaultValue ?? ''}
                                    onChange={event => onUpdateVariable(selectedVariable.name, { defaultValue: event.target.value })}
                                    placeholder={selectedVariable.placeholder || 'Default value'}
                                    className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-gray-200 placeholder:text-gray-600 outline-none transition-colors focus:border-neon-blue/40"
                                  />
                                )}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="mb-3 text-[10px] uppercase tracking-[0.22em] text-gray-500">Prompt Health</div>
                    {lintErrors.length === 0 ? (
                      <div className="rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-xs text-green-300">
                        Prompt health looks clean.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {lintErrors.map((error, index) => {
                          const lineNumber = getLineNumberForCharIndex(content, error.start);
                          const tone = error.severity === 'critical'
                            ? 'border-red-500/20 bg-red-500/10 text-red-300'
                            : error.severity === 'warning'
                              ? 'border-orange-500/20 bg-orange-500/10 text-orange-300'
                              : 'border-blue-500/20 bg-blue-500/10 text-blue-300';

                          return (
                            <div key={`${error.code}-${index}`} className={`rounded-xl border px-4 py-3 ${tone}`}>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-[10px] font-bold uppercase tracking-[0.18em]">
                                  {error.severity}
                                </span>
                                <button
                                  onClick={() => handleSelectLintError(error)}
                                  className="text-[10px] font-mono text-white/70 hover:text-white"
                                >
                                  Line {lineNumber}
                                </button>
                              </div>
                              <div className="mt-2 text-xs leading-relaxed">
                                {error.message}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {workbenchTab === 'preview' && (
            <div className="flex min-h-0 flex-1 flex-col p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-[10px] uppercase tracking-[0.22em] text-gray-500">Resolved Prompt</div>
                <div className="text-[10px] font-mono text-gray-500">
                  {previewContent.length.toLocaleString()} chars
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-black/20 p-4 text-xs text-gray-300 custom-scrollbar">
                {isPreviewLoading ? (
                  <div className="flex h-full items-center justify-center text-neon-blue">
                    Resolving preview...
                  </div>
                ) : previewContent.trim() ? (
                  <pre className="whitespace-pre-wrap font-mono">{previewContent}</pre>
                ) : (
                  <div className="flex h-full items-center justify-center text-gray-500">
                    Start writing to preview the final prompt.
                  </div>
                )}
              </div>
            </div>
          )}

          {workbenchTab === 'versions' && (
            <div className="flex min-h-0 flex-1 flex-col p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-[10px] uppercase tracking-[0.22em] text-gray-500">Saved Versions</div>
                <div className="flex items-center gap-2 text-[10px]">
                  <div className="rounded-full border border-green-500/20 bg-green-500/10 px-2.5 py-1 text-green-300">
                    +{versionDiffSummary.added}
                  </div>
                  <div className="rounded-full border border-red-500/20 bg-red-500/10 px-2.5 py-1 text-red-300">
                    -{versionDiffSummary.removed}
                  </div>
                  <div className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-gray-400">
                    {versions.length} Snapshots
                  </div>
                </div>
              </div>

              {versions.length === 0 ? (
                <div className="flex min-h-0 flex-1 items-center justify-center rounded-2xl border border-white/10 bg-black/20 text-gray-500">
                  Save this prompt to start building a version timeline.
                </div>
              ) : (
                <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
                  <div className="overflow-y-auto rounded-2xl border border-white/10 bg-black/20 p-2 custom-scrollbar">
                    <div className="mb-2 px-2 text-[10px] uppercase tracking-[0.18em] text-gray-500">
                      Snapshot List
                    </div>
                    <div className="space-y-2">
                      {versions.map((version, index) => {
                        const isSelected = selectedVersion?.id === version.id;
                        return (
                          <button
                            key={version.id}
                            onClick={() => setSelectedVersionId(version.id)}
                            className={`w-full rounded-2xl border px-3 py-3 text-left transition-colors ${
                              isSelected
                                ? 'border-neon-blue/30 bg-neon-blue/10'
                                : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-400">
                                Save {versions.length - index}
                              </span>
                              <span className="text-[10px] text-gray-500">
                                {new Date(version.timestamp).toLocaleTimeString()}
                              </span>
                            </div>
                            <div className="mt-2 text-xs text-white">
                              {new Date(version.timestamp).toLocaleDateString()}
                            </div>
                            <div className="mt-2 truncate text-[10px] text-gray-500">
                              {version.note || version.content.split('\n')[0] || 'Snapshot'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="min-h-0 overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                    <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.18em] text-gray-500">
                          Compare Snapshot to Current Draft
                        </div>
                        <div className="mt-1 text-xs text-gray-400">
                          {selectedVersion ? formatRuntimeTimestamp(selectedVersion.timestamp) : 'No snapshot selected'}
                        </div>
                      </div>
                      <div className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] text-gray-400">
                        {versionDiffSummary.changed} Changed Lines
                      </div>
                    </div>

                    <div className="min-h-0 overflow-y-auto p-3 custom-scrollbar">
                      {versionDiffSummary.changed === 0 ? (
                        <div className="flex h-full min-h-[180px] items-center justify-center rounded-2xl border border-green-500/20 bg-green-500/10 text-sm text-green-300">
                          Current draft matches this saved version.
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {versionDiffRows.map((row, index) => {
                            const leftTone = row.type === 'removed'
                              ? 'bg-red-500/10 text-red-200'
                              : row.type === 'unchanged'
                                ? 'bg-white/[0.02] text-gray-500'
                                : 'bg-transparent text-gray-700';
                            const rightTone = row.type === 'added'
                              ? 'bg-green-500/10 text-green-200'
                              : row.type === 'unchanged'
                                ? 'bg-white/[0.02] text-gray-500'
                                : 'bg-transparent text-gray-700';

                            return (
                              <div key={`${row.type}-${index}`} className="grid grid-cols-2 gap-2">
                                <div className={`rounded-xl border border-white/5 px-3 py-2 ${leftTone}`}>
                                  <div className="mb-1 text-[10px] text-white/40">
                                    {row.leftLineNumber ?? ' '}
                                  </div>
                                  <pre className="whitespace-pre-wrap break-words font-mono text-[11px]">
                                    {row.leftText || ' '}
                                  </pre>
                                </div>
                                <div className={`rounded-xl border border-white/5 px-3 py-2 ${rightTone}`}>
                                  <div className="mb-1 text-[10px] text-white/40">
                                    {row.rightLineNumber ?? ' '}
                                  </div>
                                  <pre className="whitespace-pre-wrap break-words font-mono text-[11px]">
                                    {row.rightText || ' '}
                                  </pre>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {workbenchTab === 'output' && (
            <div className="flex min-h-0 flex-1 flex-col p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-[10px] uppercase tracking-[0.22em] text-gray-500">Runtime Output</div>
                <div className="flex items-center gap-2">
                  {runState.isRunning && (
                    <button
                      onClick={handleCancelRun}
                      className="flex items-center gap-1.5 rounded-full border border-red-500/20 bg-red-500/10 px-2.5 py-1 text-[10px] text-red-300 transition-colors hover:border-red-400/40 hover:text-white"
                    >
                      <Square className="h-3 w-3" />
                      Cancel
                    </button>
                  )}
                  <button
                    onClick={() => copyToClipboard(outputCopyText, 'Output copied.')}
                    disabled={!outputCopyText}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] transition-colors ${
                      outputCopyText
                        ? 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-neon-blue/30 hover:text-neon-blue'
                        : 'border-white/5 bg-white/[0.02] text-gray-600 cursor-not-allowed'
                    }`}
                  >
                    <Clipboard className="h-3 w-3" />
                    Copy Output
                  </button>
                  <button
                    onClick={() => copyToClipboard(promptCopyText, 'Resolved prompt copied.')}
                    disabled={!promptCopyText}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] transition-colors ${
                      promptCopyText
                        ? 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-neon-blue/30 hover:text-neon-blue'
                        : 'border-white/5 bg-white/[0.02] text-gray-600 cursor-not-allowed'
                    }`}
                  >
                    <Clipboard className="h-3 w-3" />
                    Copy Prompt
                  </button>
                  <button
                    onClick={() => {
                      onClearRunState();
                      onNotify('Runtime output cleared.', 'info');
                    }}
                    disabled={!canClearRuntime}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] transition-colors ${
                      canClearRuntime
                        ? 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-red-500/30 hover:text-red-300'
                        : 'border-white/5 bg-white/[0.02] text-gray-600 cursor-not-allowed'
                    }`}
                  >
                    <Trash className="h-3 w-3" />
                    Clear History
                  </button>
                  <div className={`rounded-full border px-2.5 py-1 text-[10px] ${
                    activeRunStatus === 'running'
                      ? 'border-neon-blue/30 bg-neon-blue/10 text-neon-blue'
                      : activeRunStatus === 'cancelled'
                        ? 'border-white/10 bg-white/[0.03] text-gray-300'
                      : activeRunStatus === 'error'
                        ? 'border-red-500/20 bg-red-500/10 text-red-300'
                        : activeRunStatus === 'success'
                          ? 'border-green-500/20 bg-green-500/10 text-green-300'
                          : 'border-white/10 bg-white/[0.03] text-gray-500'
                  }`}>
                    {activeRunStatus === 'running'
                      ? 'Running'
                      : activeRunStatus === 'cancelled'
                        ? 'Cancelled'
                      : activeRunStatus === 'error'
                        ? 'Failed'
                        : activeRunStatus === 'success'
                          ? 'Ready'
                          : 'Idle'}
                  </div>
                </div>
              </div>
              {(runState.history?.length ?? 0) === 0 ? (
                <div className="flex min-h-0 flex-1 items-center justify-center rounded-2xl border border-white/10 bg-black/20 text-gray-500">
                  Run this prompt to inspect model output here.
                </div>
              ) : (
                <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
                  <div className="overflow-y-auto rounded-2xl border border-white/10 bg-black/20 p-2 custom-scrollbar">
                    <div className="mb-2 px-2 text-[10px] uppercase tracking-[0.18em] text-gray-500">
                      Session History
                    </div>
                    <div className="space-y-2">
                      {(runState.history ?? []).map(entry => {
                        const isSelected = selectedHistoryEntry?.id === entry.id;
                        return (
                          <button
                            key={entry.id}
                            onClick={() => setSelectedRunId(entry.id)}
                            className={`w-full rounded-2xl border px-3 py-3 text-left transition-colors ${
                              isSelected
                                ? 'border-neon-blue/30 bg-neon-blue/10'
                                : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-[10px] uppercase tracking-[0.18em] text-gray-400">
                                {entry.modelName}
                              </span>
                              <span className={`rounded-full border px-2 py-0.5 text-[9px] uppercase tracking-[0.18em] ${
                                entry.status === 'running'
                                  ? 'border-neon-blue/30 bg-neon-blue/10 text-neon-blue'
                                  : entry.status === 'success'
                                    ? 'border-green-500/20 bg-green-500/10 text-green-300'
                                    : entry.status === 'cancelled'
                                      ? 'border-white/10 bg-white/[0.03] text-gray-300'
                                      : 'border-red-500/20 bg-red-500/10 text-red-300'
                              }`}>
                                {entry.status}
                              </span>
                            </div>
                            <div className="mt-2 text-[10px] text-gray-500">
                              {formatRuntimeTimestamp(entry.finishedAt ?? entry.startedAt)}
                            </div>
                            <div className="mt-2 truncate text-xs text-gray-300">
                              {entry.output || entry.error || entry.resolvedPrompt}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="min-h-0 overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                    <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.18em] text-gray-500">Selected Run</div>
                        <div className="mt-1 text-xs text-gray-400">
                          {activeRunModel} • {formatRuntimeTimestamp(activeRunTimestamp)}
                          {typeof activeRunDuration === 'number' ? ` • ${activeRunDuration}ms` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="min-h-0 overflow-y-auto p-4 custom-scrollbar">
                      {activeRunStatus === 'running' ? (
                        <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 text-neon-blue">
                          <div className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                          <div className="text-xs">Running against {activeRunModel}...</div>
                        </div>
                      ) : activeRunStatus === 'error' ? (
                        <div className="space-y-3">
                          <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                            {selectedHistoryEntry?.error}
                          </div>
                          {selectedHistoryEntry?.resolvedPrompt && (
                            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[11px] text-gray-400">
                              <div className="mb-2 text-[10px] uppercase tracking-[0.18em] text-gray-500">
                                Resolved Prompt
                              </div>
                              <pre className="whitespace-pre-wrap font-mono">{selectedHistoryEntry.resolvedPrompt}</pre>
                            </div>
                          )}
                        </div>
                      ) : activeRunStatus === 'cancelled' ? (
                        <div className="space-y-3">
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-gray-300">
                            This run was cancelled before completion.
                          </div>
                          {selectedHistoryEntry?.resolvedPrompt && (
                            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[11px] text-gray-400">
                              <div className="mb-2 text-[10px] uppercase tracking-[0.18em] text-gray-500">
                                Resolved Prompt
                              </div>
                              <pre className="whitespace-pre-wrap font-mono">{selectedHistoryEntry.resolvedPrompt}</pre>
                            </div>
                          )}
                        </div>
                      ) : selectedHistoryEntry?.output ? (
                        <pre className="whitespace-pre-wrap font-mono text-xs text-gray-300">{selectedHistoryEntry.output}</pre>
                      ) : (
                        <div className="flex min-h-[220px] items-center justify-center text-gray-500">
                          Select a run from history to inspect it here.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
