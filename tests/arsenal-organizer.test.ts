import { describe, expect, it } from 'vitest';
import { buildSnippetGroups } from '../services/arsenalOrganizer';
import { ArsenalSnippet } from '../types';

const snippets: ArsenalSnippet[] = [
  {
    id: 's1',
    category: 'persona',
    title: 'Research Analyst',
    description: '',
    content: 'Analyze a user research interview and extract key patterns.',
    targetBlock: 'context',
    tags: ['research', 'analysis'],
    isFavorite: false,
  },
  {
    id: 's2',
    category: 'format',
    title: 'JSON Output',
    description: '',
    content: 'Return the result as strict JSON.',
    targetBlock: 'output',
    tags: ['json', 'api'],
    isFavorite: false,
  },
  {
    id: 's3',
    category: 'shield',
    title: 'Concise Response',
    description: '',
    content: 'Keep the output concise and avoid filler.',
    targetBlock: 'constraints',
    tags: ['concise'],
    isFavorite: false,
  },
];

describe('buildSnippetGroups', () => {
  it('surfaces a recommended group when context strongly matches snippets', () => {
    const groups = buildSnippetGroups(
      snippets,
      '',
      'We need help analyzing research interviews and extracting patterns from feedback.'
    );

    expect(groups[0]?.label).toBe('Recommended');
    expect(groups[0]?.items.map(item => item.id)).toContain('s1');
    expect(groups.slice(1).flatMap(group => group.items.map(item => item.id))).not.toContain('s1');
  });

  it('matches snippet tags during search for faster retrieval', () => {
    const groups = buildSnippetGroups(snippets, 'api');

    expect(groups).toHaveLength(1);
    expect(groups[0].items.map(item => item.id)).toEqual(['s2']);
  });
});
