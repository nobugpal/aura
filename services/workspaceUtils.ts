import { Category, EditorTab, Prompt } from '../types';
import { buildPromptVersions } from './editorRuntime';
import { syncPromptVariables } from './variableSystem';

interface BuildSavedPromptOptions {
  tab: EditorTab;
  existingPrompt?: Prompt;
  now: number;
}

export const buildSavedPrompt = ({ tab, existingPrompt, now }: BuildSavedPromptOptions): Prompt => {
  const nextId = existingPrompt?.id ?? tab.originalPromptId ?? tab.id;
  const safeTitle = tab.title.trim() || existingPrompt?.title || 'Untitled Synapse';
  const savedVariables = syncPromptVariables(
    tab.content,
    tab.variables ?? existingPrompt?.variables ?? []
  );

  return {
    ...existingPrompt,
    id: nextId,
    title: safeTitle,
    content: tab.content,
    updatedAt: now,
    createdAt: existingPrompt?.createdAt ?? now,
    tags: existingPrompt?.tags ?? [],
    versions: buildPromptVersions(existingPrompt?.versions ?? [], tab.content, now),
    isFavorite: existingPrompt?.isFavorite ?? false,
    variables: savedVariables,
  };
};

export const resolveFolderNavLabel = (
  categories: Category[],
  categoryId: string,
  fallbackLabel: string
): string => {
  const queue = [...categories];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    if (current.id === categoryId) return current.name;
    queue.push(...current.children);
  }

  return fallbackLabel;
};
