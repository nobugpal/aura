
import { ModelSpec, LLMProvider } from "../types";

// A curated registry of popular models with their technical specs
export const MODEL_REGISTRY: Record<string, ModelSpec> = {
    // GEMINI
    'gemini-3-flash-preview': {
        id: 'gemini-3-flash-preview', name: 'Gemini 1.5 Flash', provider: 'gemini',
        contextWindow: 1000000, costPer1kInput: 0.00035, costPer1kOutput: 0.00105, isVision: true
    },
    'gemini-3-pro-preview': {
        id: 'gemini-3-pro-preview', name: 'Gemini 1.5 Pro', provider: 'gemini',
        contextWindow: 2000000, costPer1kInput: 0.0035, costPer1kOutput: 0.0105, isVision: true
    },
    
    // OPENAI
    'gpt-4o': {
        id: 'gpt-4o', name: 'GPT-4o', provider: 'openai',
        contextWindow: 128000, costPer1kInput: 0.005, costPer1kOutput: 0.015, isVision: true
    },
    'gpt-4-turbo': {
        id: 'gpt-4-turbo', name: 'GPT-4 Turbo', provider: 'openai',
        contextWindow: 128000, costPer1kInput: 0.01, costPer1kOutput: 0.03
    },
    'gpt-3.5-turbo': {
        id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo', provider: 'openai',
        contextWindow: 16385, costPer1kInput: 0.0005, costPer1kOutput: 0.0015
    },

    // ANTHROPIC
    'claude-3-5-sonnet-20240620': {
        id: 'claude-3-5-sonnet-20240620', name: 'Claude 3.5 Sonnet', provider: 'anthropic',
        contextWindow: 200000, costPer1kInput: 0.003, costPer1kOutput: 0.015
    },
    'claude-3-opus-20240229': {
        id: 'claude-3-opus-20240229', name: 'Claude 3 Opus', provider: 'anthropic',
        contextWindow: 200000, costPer1kInput: 0.015, costPer1kOutput: 0.075
    },

    // OLLAMA (Local - Cost is effectively zero or energy cost)
    'llama3': {
        id: 'llama3', name: 'Llama 3 (Local)', provider: 'ollama',
        contextWindow: 8192, costPer1kInput: 0, costPer1kOutput: 0
    }
};

export const getModelSpec = (modelId: string): ModelSpec => {
    return MODEL_REGISTRY[modelId] || {
        id: modelId,
        name: modelId,
        provider: 'openai', // fallback
        contextWindow: 4096, // safe fallback
        costPer1kInput: 0,
        costPer1kOutput: 0
    };
};
