
import { ArsenalSnippet } from "../types";

// A lightweight, Local-First Recommendation Engine using Set Theory.
// Zero dependencies, runs in main thread (fast enough for <1000 items).

export const neuralLite = {
    tokenize: (text: string): Set<string> => {
        if (!text) return new Set();
        return new Set(
            text.toLowerCase()
                .replace(/[^\w\s]/g, '')
                .split(/\s+/)
                .filter(w => w.length > 3) // Filter stop words by length heuristic
        );
    },

    calculateJaccardScore: (tokensA: Set<string>, tokensB: Set<string>): number => {
        if (tokensA.size === 0 || tokensB.size === 0) return 0;
        
        let intersection = 0;
        tokensA.forEach(t => {
            if (tokensB.has(t)) intersection++;
        });

        const union = tokensA.size + tokensB.size - intersection;
        return intersection / union;
    },

    // Returns a sorted copy of snippets based on relevance to context
    rankSnippets: (context: string, snippets: ArsenalSnippet[]): ArsenalSnippet[] => {
        if (!context || context.length < 10) return snippets;

        const contextTokens = neuralLite.tokenize(context);
        
        // Cache snippet tokens could be an optimization, but for <1000 items,
        // on-the-fly tokenization is fine (~5ms).
        const ranked = snippets.map(s => {
            // Weight title tokens higher
            const titleTokens = neuralLite.tokenize(s.title);
            const contentTokens = neuralLite.tokenize(s.content);
            const tagTokens = new Set(s.tags.map(t => t.toLowerCase()));

            const titleScore = neuralLite.calculateJaccardScore(contextTokens, titleTokens) * 2.0;
            const contentScore = neuralLite.calculateJaccardScore(contextTokens, contentTokens);
            const tagScore = neuralLite.calculateJaccardScore(contextTokens, tagTokens) * 1.5;

            return {
                ...s,
                _score: titleScore + contentScore + tagScore
            };
        });

        // Sort descending by score
        return ranked.sort((a, b) => (b._score || 0) - (a._score || 0));
    }
};
