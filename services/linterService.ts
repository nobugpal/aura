
import { LintError } from "../types";

/**
 * AURA Linter Engine
 * Scans prompts for semantic weaknesses, negative constraints, and formatting issues.
 */

export const lintPrompt = (text: string, variables: string[]): LintError[] => {
    const errors: LintError[] = [];
    const lowerText = text.toLowerCase();

    // 1. Negative Constraints (The "Pink Elephant" Problem)
    // LLMs struggle with "Don't".
    const negativePatterns = [
        { regex: /\b(don't|do not|never)\b.{0,20}\b(mention|say|speak|write)\b/gi, fix: "Instead, strictly focus on..." },
        { regex: /\b(no)\b.{0,10}\b(yapping|chatting|filler)\b/gi, fix: "Be concise and direct." },
    ];

    negativePatterns.forEach(p => {
        let match;
        while ((match = p.regex.exec(text)) !== null) {
            errors.push({
                code: 'negative_constraint',
                message: "Negative constraints ('Don't do X') are weak. State what to do instead.",
                severity: 'warning',
                start: match.index,
                end: match.index + match[0].length,
                fix: p.fix
            });
        }
    });

    // 2. Ambiguity Detectors
    const ambiguousWords = ['briefly', 'short', 'appropriate', 'reasonable', 'interesting'];
    ambiguousWords.forEach(word => {
        const regex = new RegExp(`\\b${word}\\b`, 'gi');
        let match;
        while ((match = regex.exec(text)) !== null) {
            errors.push({
                code: 'ambiguity',
                message: `"${match[0]}" is subjective. Use specific metrics (e.g. '3 sentences', '5 bullet points').`,
                severity: 'suggestion',
                start: match.index,
                end: match.index + match[0].length
            });
        }
    });

    // 3. Unused Variables
    // Check if defined variables ({{var}}) are actually used in the text? 
    // Wait, PrismEditor defines variables *by* typing them. 
    // Linter Logic Check: Are there empty braces or malformed variables?
    const malformedVars = /\{\{\s*\}\}/g;
    let malMatch;
    while ((malMatch = malformedVars.exec(text)) !== null) {
         errors.push({
            code: 'empty_var',
            message: "Empty variable detected.",
            severity: 'critical',
            start: malMatch.index,
            end: malMatch.index + malMatch[0].length
        });
    }

    // 4. Length Sanity
    if (text.length > 50 && !text.includes('#')) {
        errors.push({
            code: 'structure_missing',
            message: "Large prompt detected without Markdown headers. Use '# Context' to organize.",
            severity: 'warning',
            start: 0,
            end: 20
        });
    }

    return errors;
};
