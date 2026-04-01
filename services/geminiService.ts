
import { GoogleGenAI } from "@google/genai";
import { OptimizationStrategy, ContextAnalysis, Category, ArchitectQuestion, PredictiveChip, PrismStructure } from "../types";

// Initialize Gemini Client
const apiKey = process.env.API_KEY || ''; 
const ai = new GoogleGenAI({ apiKey });

const MODEL_FAST = 'gemini-3-flash-preview';
const MODEL_SMART = 'gemini-3-pro-preview';

/**
 * Optimizes a prompt based on a selected strategy using the Alchemist engine.
 */
export const optimizePrompt = async (
  originalPrompt: string, 
  strategy: OptimizationStrategy
): Promise<string> => {
  if (!originalPrompt) return "";

  let userPrompt = "";

  switch (strategy) {
    case OptimizationStrategy.CLARITY:
      userPrompt = `Refine the following prompt to be concise, clear, and remove ambiguity. Keep the original intent. \n\nIMPORTANT: Output in the SAME language as the input.\n\n"${originalPrompt}"`;
      break;
    case OptimizationStrategy.CREATIVE:
      userPrompt = `Expand the following prompt to encourage more creative outputs. \n\nIMPORTANT: Output in the SAME language as the input.\n\n"${originalPrompt}"`;
      break;
    case OptimizationStrategy.STRUCTURE:
      userPrompt = `Rewrite the following prompt using the CO-STAR framework. \n\nIMPORTANT: Output in the SAME language as the input.\n\n"${originalPrompt}"`;
      break;
    case OptimizationStrategy.CODE:
      userPrompt = `Optimize the following prompt specifically for generating high-quality code. \n\nIMPORTANT: Output in the SAME language as the input.\n\n"${originalPrompt}"`;
      break;
  }

  try {
    const response = await ai.models.generateContent({
      model: MODEL_SMART,
      contents: userPrompt,
      config: { temperature: 0.7 }
    });
    return response.text || "";
  } catch (error) {
    console.error("Alchemist failed:", error);
    return "Optimization failed.";
  }
};

/**
 * Refines a specific selection of text based on user instruction.
 */
export const refineText = async (selection: string, instruction: string): Promise<string> => {
    const prompt = `
    You are a precision text editor AI.
    Task: Rewrite the following text based strictly on the user's instruction.
    User Instruction: "${instruction}"
    Original Text: "${selection}"
    
    CRITICAL RULE: DETECT THE LANGUAGE OF THE ORIGINAL TEXT. YOU MUST OUTPUT IN THAT EXACT SAME LANGUAGE. DO NOT TRANSLATE.
    
    Output ONLY the rewritten text. No explanations.
    `;
    try {
        const response = await ai.models.generateContent({
            model: MODEL_FAST,
            contents: prompt,
        });
        return response.text || selection;
    } catch (error) {
        return selection;
    }
};

/**
 * Translates text into high-quality Prompt English.
 */
export const translateToPromptEnglish = async (text: string): Promise<string> => {
    const prompt = `
    You are a translator specialized in LLM Prompt Engineering.
    Task: Translate the following text into clear, precise, and high-quality English.
    
    Input Text: "${text}"
    Output ONLY the English translation.
    `;
    try {
        const response = await ai.models.generateContent({
            model: MODEL_FAST,
            contents: prompt,
        });
        return response.text || text;
    } catch (error) {
        return text;
    }
};

/**
 * Formats a raw prompt into a structured Markdown-like code format (Beautify).
 */
export const formatPrompt = async (rawText: string): Promise<string> => {
    const prompt = `
    You are 'The Formatter'.
    Task: Reformat the user's raw prompt into a clean, structured Markdown format.
    
    Headers allowed: # Context, # Task, # Constraints, # Output Format, # Style
    
    CRITICAL RULES:
    1. **LANGUAGE GUARD**: DETECT the language of the "Raw Text". The output MUST BE in that SAME language. If the input is Chinese, output Chinese. If Mixed, keep it Mixed. DO NOT TRANSLATE.
    2. Do not change the core meaning.
    3. Use standard Markdown headers.
    4. Clean up excessive whitespace.
    
    Raw Text:
    "${rawText.substring(0, 3000)}"
    `;

    try {
        const response = await ai.models.generateContent({
            model: MODEL_FAST,
            contents: prompt,
        });
        return response.text || rawText;
    } catch (error) {
        console.error("Format prompt failed", error);
        return rawText;
    }
};

export const diagnosePrompt = async (promptText: string): Promise<{suggestion: string, type: 'critical' | 'improvement'}> => {
    if (promptText.length < 10) return { suggestion: "Prompt is too short.", type: 'critical' };

    const prompt = `
    You are 'Muse', an empathetic Prompt Doctor.
    Analyze the user's prompt and provide ONE single, short, helpful suggestion to improve it.
    KEEP THE SUGGESTION IN THE SAME LANGUAGE AS THE PROMPT.
    
    Output JSON: { "suggestion": "...", "type": "improvement" }

    User Prompt: "${promptText.substring(0, 1000)}"
    `;

    try {
        const response = await ai.models.generateContent({
            model: MODEL_FAST,
            contents: prompt,
            config: { responseMimeType: 'application/json' }
        });
        return JSON.parse(response.text || "{}");
    } catch (error) {
        return { suggestion: "Add more context.", type: 'improvement' };
    }
};

export const suggestCompletion = async (currentText: string): Promise<string> => {
    try {
        const response = await ai.models.generateContent({
            model: MODEL_FAST,
            contents: `Complete the sentence naturally in the SAME LANGUAGE. Return ONLY the completion text.\n\n"${currentText}"`
        });
        return response.text || "";
    } catch (e) { return ""; }
};

export const structurePrompt = async (rawText: string): Promise<PrismStructure> => {
    const prompt = `
    Analyze the prompt and break it down into semantic blocks.
    MAINTAIN THE ORIGINAL LANGUAGE.
    
    Output JSON: { "context": "", "task": "", "constraints": "", "output": "", "magic": "" }
    
    Raw Text: "${rawText.substring(0, 5000)}"
    `;

    try {
        const response = await ai.models.generateContent({
            model: MODEL_FAST,
            contents: prompt,
            config: { responseMimeType: 'application/json' }
        });
        return JSON.parse(response.text || "{}") as PrismStructure;
    } catch (error) {
        return { context: "", task: rawText, constraints: "", output: "", magic: "" };
    }
};

export const structureToMarkdown = (structure: PrismStructure): string => {
    let md = "";
    if (structure.context) md += `# Context\n${structure.context}\n\n`;
    if (structure.task) md += `# Task\n${structure.task}\n\n`;
    if (structure.constraints) md += `# Constraints\n${structure.constraints}\n\n`;
    if (structure.output) md += `# Output Format\n${structure.output}\n\n`;
    if (structure.magic) md += `# Style\n${structure.magic}\n\n`;
    return md.trim();
};

export const runPromptInPlayground = async (prompt: string, modelTemp = 0.7): Promise<string> => {
  if (!prompt) return "";
  try {
    const response = await ai.models.generateContent({
      model: MODEL_FAST,
      contents: prompt,
      config: { temperature: modelTemp }
    });
    return response.text || "";
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : "Unknown error"}`;
  }
};

export const scrubSecrets = (text: string): { scrubbedText: string, hasSecrets: boolean } => {
  const patterns = [/sk-[a-zA-Z0-9]{20,}/g, /AKIA[0-9A-Z]{16}/g];
  let scrubbedText = text;
  let hasSecrets = false;
  patterns.forEach(pattern => {
    if (pattern.test(scrubbedText)) {
      hasSecrets = true;
      scrubbedText = scrubbedText.replace(pattern, "********************");
    }
  });
  return { scrubbedText, hasSecrets };
};

export const classifyPrompt = async (prompt: string, currentCategories: Category[]): Promise<string[]> => {
    const rootCats = currentCategories.map(c => c.name);
    const promptText = `
    Classify this prompt into a category hierarchy (max 3 levels).
    Current Top Categories: ${JSON.stringify(rootCats)}
    Output JSON Array of strings.
    Prompt: "${prompt.substring(0, 500)}"
    `;
    try {
        const response = await ai.models.generateContent({
            model: MODEL_FAST,
            contents: promptText,
            config: { responseMimeType: 'application/json' }
        });
        const path = JSON.parse(response.text || "[]");
        return Array.isArray(path) ? path : ["Uncategorized"];
    } catch (error) {
        return ["Uncategorized"];
    }
};

export const generatePredictiveOptions = async (currentInput: string, history: any[]): Promise<ArchitectQuestion> => {
  const prompt = `
  You are 'The Architect'. User Goal: "${currentInput}".
  Ask ONE critical question to improve the prompt.
  Output JSON: { "id": "q1", "text": "Question?", "chips": [{"id": "c1", "label": "Label", "value": "Value", "icon": "🚀"}] }
  `;
  try {
    const response = await ai.models.generateContent({
      model: MODEL_FAST,
      contents: prompt,
      config: { responseMimeType: 'application/json' }
    });
    return JSON.parse(response.text || "{}");
  } catch (error) {
    return { id: "fallback", text: "Add more details?", chips: [] };
  }
};

export const igniteArchitectPrompt = async (goal: string, history: any[]): Promise<PrismStructure> => {
  const prompt = `
  Build a perfect prompt based on: "${goal}".
  Maintain original language.
  Output JSON: { "context": "", "task": "", "constraints": "", "output": "", "magic": "" }
  `;
  try {
    const response = await ai.models.generateContent({
      model: MODEL_SMART,
      contents: prompt,
      config: { responseMimeType: 'application/json' }
    });
    return JSON.parse(response.text || "{}");
  } catch (error) {
    return { context: "", task: goal, constraints: "", output: "", magic: "" };
  }
};

export const analyzeContextIntent = (text: string): ContextAnalysis => {
    return { type: 'text', snippet: text.substring(0, 20) };
};

// SOTA ADDITION: Ultra-Fast Title Generation
export const generateTitle = async (content: string): Promise<string> => {
    if (!content || content.length < 5) return "Untitled Synapse";
    
    // Using Flash model for sub-500ms response
    const prompt = `
    Task: Generate a very short, punchy title (max 5 words) for this content. 
    Style: GitHub Repo Name or Newspaper Headline. No quotes.
    Content: "${content.substring(0, 500)}"
    `;

    try {
        const response = await ai.models.generateContent({
            model: MODEL_FAST,
            contents: prompt,
            config: { maxOutputTokens: 20 } // Extreme optimize
        });
        return response.text?.trim() || "Untitled Synapse";
    } catch (e) {
        return "Untitled Synapse";
    }
};
