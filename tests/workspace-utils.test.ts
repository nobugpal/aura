import { describe, expect, it } from 'vitest';
import { buildSavedPrompt, resolveFolderNavLabel } from '../services/workspaceUtils';
import { Category, EditorTab, Prompt } from '../types';

describe('buildSavedPrompt', () => {
  const tab: EditorTab = {
    id: 'tab-1',
    title: 'Refined Prompt',
    content: 'New content',
    isDirty: true,
    originalPromptId: 'prompt-1',
  };

  it('preserves existing prompt metadata when saving edits', () => {
    const existingPrompt: Prompt = {
      id: 'prompt-1',
      title: 'Original Prompt',
      content: 'Old content',
      categoryId: 'creative',
      tags: ['favorite', 'workflow'],
      createdAt: 100,
      updatedAt: 200,
      versions: [],
      isFavorite: true,
    };

    const savedPrompt = buildSavedPrompt({
      tab,
      existingPrompt,
      now: 999,
    });

    expect(savedPrompt).toMatchObject({
      id: 'prompt-1',
      title: 'Refined Prompt',
      content: 'New content',
      categoryId: 'creative',
      tags: ['favorite', 'workflow'],
      createdAt: 100,
      updatedAt: 999,
      isFavorite: true,
    });
  });

  it('creates sensible defaults for brand new prompts', () => {
    const savedPrompt = buildSavedPrompt({
      tab: {
        id: 'new-1',
        title: '',
        content: 'Draft',
        isDirty: true,
        originalPromptId: null,
      },
      now: 500,
    });

    expect(savedPrompt).toMatchObject({
      id: 'new-1',
      title: 'Untitled Synapse',
      content: 'Draft',
      tags: [],
      createdAt: 500,
      updatedAt: 500,
      isFavorite: false,
    });
    expect(savedPrompt.versions).toHaveLength(1);
    expect(savedPrompt.versions[0]).toMatchObject({
      content: 'Draft',
      timestamp: 500,
    });
  });

  it('syncs structured variables into saved prompts without losing defaults', () => {
    const existingPrompt: Prompt = {
      id: 'prompt-variables',
      title: 'Variable Prompt',
      content: 'Hello {{name}}',
      tags: [],
      createdAt: 100,
      updatedAt: 200,
      versions: [],
      isFavorite: false,
      variables: [{ name: 'name', defaultValue: 'Ada', source: 'detected' }],
    };

    const savedPrompt = buildSavedPrompt({
      tab: {
        id: 'prompt-variables',
        title: 'Variable Prompt',
        content: 'Hello {{name}} from {{company}}',
        isDirty: true,
        originalPromptId: 'prompt-variables',
        variables: [{ name: 'name', defaultValue: 'Ada', source: 'detected' }],
      },
      existingPrompt,
      now: 999,
    });

    expect(savedPrompt.variables).toEqual([
      { name: 'name', defaultValue: 'Ada', source: 'detected', type: 'text' },
      { name: 'company', defaultValue: '', source: 'detected', type: 'text' },
    ]);
  });

  it('creates a new saved version when the prompt content changes', () => {
    const existingPrompt: Prompt = {
      id: 'prompt-versioned',
      title: 'Versioned Prompt',
      content: 'Old content',
      tags: [],
      createdAt: 100,
      updatedAt: 200,
      versions: [
        { id: 'version-old', content: 'Old content', timestamp: 200 },
      ],
      isFavorite: false,
    };

    const savedPrompt = buildSavedPrompt({
      tab: {
        id: 'prompt-versioned',
        title: 'Versioned Prompt',
        content: 'New content',
        isDirty: true,
        originalPromptId: 'prompt-versioned',
      },
      existingPrompt,
      now: 999,
    });

    expect(savedPrompt.versions).toHaveLength(2);
    expect(savedPrompt.versions[0]).toMatchObject({
      content: 'New content',
      timestamp: 999,
    });
    expect(savedPrompt.versions[1]).toEqual(existingPrompt.versions[0]);
  });

  it('does not duplicate the latest version when content is unchanged', () => {
    const existingPrompt: Prompt = {
      id: 'prompt-same',
      title: 'Stable Prompt',
      content: 'Current content',
      tags: [],
      createdAt: 100,
      updatedAt: 200,
      versions: [
        { id: 'version-current', content: 'Current content', timestamp: 200 },
      ],
      isFavorite: false,
    };

    const savedPrompt = buildSavedPrompt({
      tab: {
        id: 'prompt-same',
        title: 'Stable Prompt',
        content: 'Current content',
        isDirty: true,
        originalPromptId: 'prompt-same',
      },
      existingPrompt,
      now: 999,
    });

    expect(savedPrompt.versions).toEqual(existingPrompt.versions);
  });
});

describe('resolveFolderNavLabel', () => {
  it('resolves nested category names instead of reusing the root label', () => {
    const categories: Category[] = [
      {
        id: 'root',
        name: 'Root',
        parentId: null,
        children: [
          {
            id: 'child',
            name: 'Nested Child',
            parentId: 'root',
            children: [],
          },
        ],
      },
    ];

    expect(resolveFolderNavLabel(categories, 'child', 'Root')).toBe('Nested Child');
  });
});
