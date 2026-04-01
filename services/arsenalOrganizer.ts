import { ArsenalSnippet } from '../types';
import { neuralLite } from './neuralLite';

export interface SnippetGroup {
  key: string;
  label: string;
  items: ArsenalSnippet[];
  tone: 'default' | 'signal';
}

const matchesSnippetSearch = (snippet: ArsenalSnippet, query: string) => {
  if (!query) return true;

  const lowerQuery = query.toLowerCase();
  return (
    snippet.title.toLowerCase().includes(lowerQuery) ||
    snippet.content.toLowerCase().includes(lowerQuery) ||
    snippet.tags.some(tag => tag.toLowerCase().includes(lowerQuery))
  );
};

export const buildSnippetGroups = (
  snippets: ArsenalSnippet[],
  search: string,
  activeContext = '',
  recommendedLimit = 4
): SnippetGroup[] => {
  const filteredSnippets = snippets
    .filter(snippet => matchesSnippetSearch(snippet, search))
    .sort((left, right) => left.title.localeCompare(right.title));

  const groups: SnippetGroup[] = [];
  const shouldRecommend = !search.trim() && activeContext.trim().length >= 10;
  let remainingSnippets = filteredSnippets;

  if (shouldRecommend) {
    const rankedSnippets = neuralLite.rankSnippets(activeContext, filteredSnippets) as Array<
      ArsenalSnippet & { _score?: number }
    >;
    const recommendedSnippets = rankedSnippets
      .filter(snippet => (snippet._score ?? 0) > 0)
      .slice(0, recommendedLimit)
      .map(({ _score, ...snippet }) => snippet);

    if (recommendedSnippets.length > 0) {
      const recommendedIds = new Set(recommendedSnippets.map(snippet => snippet.id));
      groups.push({
        key: 'recommended',
        label: 'Recommended',
        items: recommendedSnippets,
        tone: 'signal',
      });
      remainingSnippets = filteredSnippets.filter(snippet => !recommendedIds.has(snippet.id));
    }
  }

  const groupedByCategory = new Map<string, ArsenalSnippet[]>();
  remainingSnippets.forEach(snippet => {
    const category = snippet.category || 'Uncategorized';
    const items = groupedByCategory.get(category) ?? [];
    items.push(snippet);
    groupedByCategory.set(category, items);
  });

  return [
    ...groups,
    ...Array.from(groupedByCategory.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([label, items]) => ({
        key: label,
        label,
        items,
        tone: 'default' as const,
      })),
  ];
};
