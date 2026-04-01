
import { GoogleGenAI, HarmBlockThreshold, HarmCategory } from "@google/genai";
import { OptimizationStrategy, ContextAnalysis, Category, ArchitectQuestion, PredictiveChip, PrismStructure, LLMSettings, InterviewTurn } from "../types";
import { db } from "./db";
import { migrateLegacySettings, resolveActiveProfile } from "./modelConfigService";

// --- ARCHITECT LEVEL HELPERS ---

const cleanJsonOutput = (text: string): string => {
    if (!text) return "{}";
    let cleaned = text.trim();
    cleaned = cleaned.replace(/```json/gi, '').replace(/```/g, '');
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1) return JSON.stringify({ task: text });
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
    cleaned = cleaned.replace(/[\x00-\x1F\x7F-\x9F]/g, (c) => ["\r", "\n", "\t"].includes(c) ? c : "");
    return cleaned;
};

const createAbortError = () => {
    const error = new Error("Execution cancelled");
    error.name = 'AbortError';
    return error;
};

const extractField = (text: string, key: string) => {
    const regex = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "i");
    const match = text.match(regex);
    return match ? match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\') : "";
};

const safeParsePrism = (jsonString: string, rawInput: string): PrismStructure => {
    try {
        const parsed = JSON.parse(jsonString);
        return {
            context: parsed.context || "",
            task: parsed.task || rawInput,
            constraints: parsed.constraints || "",
            output: parsed.output || "",
            magic: parsed.magic || ""
        };
    } catch (e) {
        return {
            context: extractField(jsonString, "context"),
            task: extractField(jsonString, "task") || rawInput,
            constraints: extractField(jsonString, "constraints"),
            output: extractField(jsonString, "output"),
            magic: extractField(jsonString, "magic")
        };
    }
};

// --- GATEWAY CORE ---

export const getSettings = async (): Promise<LLMSettings> => {
    const [profiles, runtimeSettings] = await Promise.all([
        db.modelProfiles.orderBy('updatedAt').reverse().toArray(),
        db.settings.get('global')
    ]);

    if (profiles.length === 0) {
        const migrated = migrateLegacySettings(runtimeSettings, Date.now());
        await db.modelProfiles.bulkPut(migrated.profiles);
        await db.settings.put(migrated.runtimeSettings);
        return migrated.profiles[0];
    }

    return resolveActiveProfile(profiles, runtimeSettings);
};

export const resolveDynamicVariables = async (text: string): Promise<string> => {
    let resolved = text;
    const now = new Date();
    resolved = resolved.replace(/\{\{date\}\}/gi, now.toLocaleDateString());
    resolved = resolved.replace(/\{\{time\}\}/gi, now.toLocaleTimeString());
    return resolved;
};

const delay = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
        reject(createAbortError());
        return;
    }

    const timeout = setTimeout(() => {
        cleanup();
        resolve();
    }, ms);

    const handleAbort = () => {
        clearTimeout(timeout);
        cleanup();
        reject(createAbortError());
    };

    const cleanup = () => {
        signal?.removeEventListener('abort', handleAbort);
    };

    signal?.addEventListener('abort', handleAbort, { once: true });
});

// Unified Call Function with Retry
const callLLM = async (
    prompt: string,
    systemInstruction?: string,
    temperatureOverride?: number,
    jsonMode = false,
    settingsOverride?: LLMSettings,
    signal?: AbortSignal
): Promise<string> => {
    const settings = settingsOverride ?? await getSettings();
    const finalPrompt = await resolveDynamicVariables(prompt);
    
    const temperature = temperatureOverride !== undefined ? temperatureOverride : (settings.temperature ?? 0.7);
    const maxTokens = settings.maxTokens;
    
    // Combine Global System Prompt with Task Specific System Prompt
    let effectiveSystem = systemInstruction || "";
    if (settings.systemPrompt) {
        effectiveSystem = `${settings.systemPrompt}\n\n${effectiveSystem}`;
    }

    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts) {
        try {
            if (signal?.aborted) throw createAbortError();

            // 1. OLLAMA (Local)
            if (settings.provider === 'ollama') {
                let baseUrl = settings.baseUrl || 'http://localhost:11434';
                baseUrl = baseUrl.replace(/\/$/, ''); // Normalize trailing slash
                
                const res = await fetch(`${baseUrl}/api/generate`, {
                    method: 'POST',
                    signal,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model: settings.modelName,
                        prompt: finalPrompt,
                        system: effectiveSystem,
                        stream: false,
                        options: { 
                            temperature, 
                            num_predict: maxTokens 
                        },
                        format: jsonMode ? 'json' : undefined
                    })
                });
                if (!res.ok) throw new Error(`Ollama Error ${res.status}: ${res.statusText}`);
                const data = await res.json();
                return data.response;
            }

            // 2. OPENAI (Cloud)
            if (settings.provider === 'openai') {
                if (!settings.apiKey) throw new Error("OpenAI API Key is missing. Check Settings.");
                const baseUrl = settings.baseUrl || 'https://api.openai.com/v1'; // PROXY SUPPORT

                const res = await fetch(`${baseUrl}/chat/completions`, {
                    method: 'POST',
                    signal,
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${settings.apiKey}`
                    },
                    body: JSON.stringify({
                        model: settings.modelName,
                        messages: [
                            ...(effectiveSystem ? [{ role: 'system', content: effectiveSystem }] : []),
                            { role: 'user', content: finalPrompt }
                        ],
                        temperature,
                        max_tokens: maxTokens,
                        response_format: jsonMode ? { type: "json_object" } : undefined
                    })
                });
                
                const data = await res.json();
                if (data.error) throw new Error(`OpenAI API Error: ${data.error.message}`);
                if (!res.ok) throw new Error(`OpenAI HTTP Error: ${res.status}`);
                
                return data.choices?.[0]?.message?.content || "";
            }

            // 3. ANTHROPIC (Cloud)
            if (settings.provider === 'anthropic') {
                if (!settings.apiKey) throw new Error("Anthropic API Key is missing. Check Settings.");
                const baseUrl = settings.baseUrl || 'https://api.anthropic.com/v1'; // PROXY SUPPORT

                const res = await fetch(`${baseUrl}/messages`, {
                    method: 'POST',
                    signal,
                    headers: {
                        'Content-Type': 'application/json',
                        'x-api-key': settings.apiKey,
                        'anthropic-version': '2023-06-01',
                        'anthropic-dangerous-direct-browser-access': 'true' 
                    },
                    body: JSON.stringify({
                        model: settings.modelName,
                        messages: [
                            { role: 'user', content: finalPrompt }
                        ],
                        system: effectiveSystem,
                        max_tokens: maxTokens || 4096,
                        temperature
                    })
                });
                
                const data = await res.json();
                if (data.error) throw new Error(`Anthropic API Error: ${data.error.message}`);
                if (!res.ok) throw new Error(`Anthropic HTTP Error: ${res.status}`);
                
                return data.content?.[0]?.text || "";
            }

            // 4. GEMINI (Google)
            const geminiKey = settings.apiKey && settings.apiKey.length > 10 ? settings.apiKey : process.env.API_KEY;
            if (!geminiKey) throw new Error("Gemini API Key missing. Set in Settings or Environment.");

            const ai = new GoogleGenAI({ apiKey: geminiKey });
            const response = await ai.models.generateContent({
                model: settings.modelName || 'gemini-3-flash-preview',
                contents: finalPrompt,
                config: { 
                    temperature,
                    maxOutputTokens: maxTokens,
                    abortSignal: signal,
                    responseMimeType: jsonMode ? 'application/json' : 'text/plain',
                    systemInstruction: effectiveSystem,
                    safetySettings: [
                        { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                        { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                        { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                        { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                    ]
                }
            });
            
            if (!response.candidates || response.candidates.length === 0) {
                 throw new Error("Gemini returned empty response. Check safety filters.");
            }
            
            return response.text || "";

        } catch (e: any) {
            if (signal?.aborted || e?.name === 'AbortError') {
                throw createAbortError();
            }

            const isRateLimit = e.message?.includes('429') || e.status === 429 || e.code === 429 || e.message?.includes('RESOURCE_EXHAUSTED');
            
            if (isRateLimit && attempts < maxAttempts - 1) {
                attempts++;
                const waitTime = 1000 * Math.pow(2, attempts); // 2s, 4s, 8s
                console.warn(`Rate limit hit. Retrying in ${waitTime}ms... (Attempt ${attempts}/${maxAttempts})`);
                await delay(waitTime, signal);
                continue;
            }
            
            console.error("LLM Error", e);
            throw new Error(e.message || "LLM Request Failed");
        }
    }
    return "";
};


// --- SOCRATIC CONSULTANT ENGINE (AURA 2.0) ---

export const consultArchitect = async (history: InterviewTurn[]): Promise<{
    question: string;
    chips: PredictiveChip[];
    completeness: number;
    shouldCompile?: boolean;
}> => {
    // Flatten history for context
    const conversation = history.map(h => `${h.role === 'user' ? 'User' : 'Architect'}: ${h.content}`).join('\n');
    
    const systemPrompt = `
    You are 'The Architect', a Socratic Consultant for Prompt Engineering.
    
    GOAL: Gather enough information to build a PERFECT Prompt using the CO-STAR framework (Context, Objective, Style, Tone, Audience, Response).
    
    INSTRUCTIONS:
    1. Analyze the conversation history.
    2. Identify CRITICAL GAPS (e.g., missing language, specific framework, target audience, format).
    3. If completeness < 90%:
       - Ask ONE single, high-impact question to fill the biggest gap.
       - Provide 3-4 "Predictive Chips" (short, likely answers) for the user to click.
    4. If completeness >= 90%:
       - Your question should be "Ready to build?".
       - Completeness should be 100.
    5. CRITICAL: If the user says "Yes" to "Ready to build?", "Generate", or "Build it", set "shouldCompile" to true.
    
    RESPONSE FORMAT (JSON ONLY):
    {
        "question": "What programming language should I use?",
        "chips": [
            { "id": "c1", "label": "Python", "value": "Python", "icon": "🐍" },
            { "id": "c2", "label": "TypeScript", "value": "TypeScript", "icon": "📘" }
        ],
        "completeness": 45,
        "shouldCompile": false
    }
    `;

    const prompt = `Conversation History:\n${conversation}\n\nAnalyze and Respond in JSON.`;

    try {
        const res = await callLLM(prompt, systemPrompt, 0.7, true);
        const cleaned = cleanJsonOutput(res);
        return JSON.parse(cleaned);
    } catch (error) {
        console.error("Consultant Error", error);
        return { 
            question: "I need a bit more detail. What is the specific goal?", 
            chips: [], 
            completeness: 50,
            shouldCompile: false
        };
    }
};

export const compileArchitectResult = async (history: InterviewTurn[]): Promise<PrismStructure> => {
    // 1. Format the conversation for the LLM
    const conversation = history.map(h => `[${h.role === 'user' ? 'USER' : 'AI ARCHITECT'}]: ${h.content}`).join('\n');
    
    // 2. Define a strict Compiler Persona that SYNTHESIZES instead of Transcribes
    const systemPrompt = `
    You are the AURA Compiler. 
    Your job is to synthesize a high-quality, "State-of-the-Art" System Prompt based on a consulting session.

    INPUT: A conversation history between a User and an AI Architect.
    OUTPUT: A structured JSON object defining the final Prompt.

    RULES:
    1. **Context**: Define a high-level Persona based on the user's needs (e.g., "Senior Python Engineer", "Marketing Guru").
    2. **Task**: Clearly define the objective, incorporating all clarifications from the chat.
    3. **Constraints**: List specific restrictions mentioned (e.g., "No external libraries", "JSON output").
    4. **Output**: Define the exact format expected.
    5. **Style**: Define the tone.

    CRITICAL: 
    - DO NOT output the conversation history. 
    - SYNTHESIZE the final result into a clean, standalone prompt.
    - If the user spoke Chinese, the output MUST be in Chinese.
    - If the user spoke English, the output MUST be in English.
    
    Output JSON format:
    {
        "context": "...",
        "task": "...",
        "constraints": "...",
        "output": "...",
        "magic": "..."
    }
    `;

    const prompt = `Session Log:\n${conversation}\n\nCompile Final Prompt JSON.`;
    
    try {
        // 3. Call LLM
        const res = await callLLM(prompt, systemPrompt, 0.4, true);
        const cleaned = cleanJsonOutput(res);
        
        // 4. Parse with a cleaner fallback (NOT the conversation log)
        return safeParsePrism(cleaned, "Task derived from consultation."); 
    } catch (e) {
        console.error("Compilation Failed", e);
        
        // 5. Intelligent Fallback: Use the last user intent if compilation fails completely
        const lastUserMsg = [...history].reverse().find(h => h.role === 'user')?.content || "Complex Task";
        return { 
            context: "Expert AI Assistant", 
            task: lastUserMsg, 
            constraints: "High Quality, Accurate", 
            output: "Markdown", 
            magic: "Professional" 
        };
    }
};

// --- LEGACY HELPERS (Kept for compatibility) ---

export const deconstructToStructure = async (rawInput: string): Promise<PrismStructure> => {
    const sys = `You are 'The Architect'. Reverse-engineer input into CO-STAR. JSON Keys: context, task, constraints, output, magic.`;
    try {
        const res = await callLLM(`Raw Input: "${rawInput}"`, sys, 0.7, true);
        return safeParsePrism(cleanJsonOutput(res), rawInput);
    } catch (e) { return { context: "", task: rawInput, constraints: "", output: "", magic: "" }; }
};

export const regenerateSection = async (sectionName: keyof PrismStructure, currentValue: string, originalGoal: string): Promise<string> => {
    return await callLLM(`Original Goal: "${originalGoal}"\nSection: "${sectionName}"\nCurrent: "${currentValue}"\nImprove this section.`, "The Architect", 0.8);
};

export const optimizePrompt = async (originalPrompt: string, strategy: OptimizationStrategy): Promise<string> => {
    return await callLLM(originalPrompt, `Optimize using strategy: ${strategy}. SAME Language.`);
};

export const refineText = async (selection: string, instruction: string): Promise<string> => {
    return await callLLM(`Instruction: "${instruction}"\nText: "${selection}"`, "Text Editor. Output only result.");
};

export const translateToPromptEnglish = async (text: string): Promise<string> => {
    return await callLLM(text, "Translate to Prompt-Ready English.");
};

export const formatPrompt = async (rawText: string): Promise<string> => {
    return await callLLM(rawText, "Reformat to Markdown Headers (# Context, # Task...). Maintain Language.");
};

export const diagnosePrompt = async (promptText: string): Promise<{suggestion: string, type: 'critical' | 'improvement'}> => {
    try {
        const res = await callLLM(`Analyze prompt. One suggestion. JSON: { "suggestion": "...", "type": "improvement" } \nPrompt: "${promptText.substring(0, 1000)}"`, "Prompt Doctor", 0.7, true);
        return JSON.parse(cleanJsonOutput(res));
    } catch (error) { return { suggestion: "Could not analyze.", type: 'improvement' }; }
};

export const suggestCompletion = async (currentText: string): Promise<string> => {
    return await callLLM(`Complete sentence naturally:\n"${currentText}"`, "Autocomplete", 0.3);
};

export const structurePrompt = async (rawText: string): Promise<PrismStructure> => {
    try {
        const res = await callLLM(`Break down into semantic blocks. JSON. \nText: "${rawText}"`, "Structure Analyzer", 0.2, true);
        return safeParsePrism(cleanJsonOutput(res), rawText);
    } catch (error) { return { context: "", task: rawText, constraints: "", output: "", magic: "" }; }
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

export const runPromptInPlayground = async (
    prompt: string,
    modelTemp = 0.7,
    signal?: AbortSignal
): Promise<string> => {
    return await callLLM(prompt, undefined, modelTemp, false, undefined, signal);
};

export const testModelProfile = async (settings: LLMSettings): Promise<string> => {
    return await callLLM("Hello", undefined, settings.temperature, false, settings);
};

export const scrubSecrets = (text: string): { scrubbedText: string, hasSecrets: boolean } => {
  const patterns = [/sk-[a-zA-Z0-9]{20,}/g, /AKIA[0-9A-Z]{16}/g];
  let scrubbedText = text;
  let hasSecrets = false;
  patterns.forEach(pattern => {
    if (pattern.test(scrubbedText)) { hasSecrets = true; scrubbedText = scrubbedText.replace(pattern, "********************"); }
  });
  return { scrubbedText, hasSecrets };
};

export const classifyPrompt = async (prompt: string, currentCategories: Category[]): Promise<string[]> => {
    const rootCats = currentCategories.map(c => c.name);
    try {
        const res = await callLLM(`Classify (max 3 levels). Top: ${JSON.stringify(rootCats)}. JSON Array. \nPrompt: "${prompt.substring(0, 500)}"`, "Classifier", 0.1, true);
        const path = JSON.parse(cleanJsonOutput(res));
        return Array.isArray(path) ? path : ["Uncategorized"];
    } catch (error) { return ["Uncategorized"]; }
};

export const igniteArchitectPrompt = async (goal: string, history: any[]): Promise<PrismStructure> => {
  return deconstructToStructure(goal);
};

export const analyzeContextIntent = (text: string): ContextAnalysis => {
    return { type: 'text', snippet: text.substring(0, 20) };
};

export const generateTitle = async (content: string): Promise<string> => {
    if (!content || content.length < 5) return "Untitled Synapse";
    try {
        const res = await callLLM(`Generate 3-5 word title. Style: GitHub Repo. Content: "${content.substring(0, 500)}"`, "Title Gen", 0.5);
        return res.trim() || "Untitled Synapse";
    } catch (e) { return "Untitled Synapse"; }
};
