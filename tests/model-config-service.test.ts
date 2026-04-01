import { describe, expect, it } from 'vitest';
import {
  migrateLegacySettings,
  normalizeProfile,
  resolveActiveProfile,
} from '../services/modelConfigService';
import { LLMProfile, RuntimeSettings } from '../types';

describe('migrateLegacySettings', () => {
  it('migrates a legacy global config into one active profile', () => {
    const result = migrateLegacySettings({
      id: 'global',
      provider: 'openai',
      modelName: 'gpt-4o',
      temperature: 0.4,
    }, 100);

    expect(result.runtimeSettings.activeProfileId).toBe(result.profiles[0].id);
    expect(result.profiles[0]).toMatchObject({
      provider: 'openai',
      modelName: 'gpt-4o',
      temperature: 0.4,
    });
  });
});

describe('resolveActiveProfile', () => {
  it('falls back to the first available profile when the active id is missing', () => {
    const profiles: LLMProfile[] = [
      {
        id: 'p1',
        name: 'Gemini Fast',
        provider: 'gemini',
        modelName: 'gemini-3-flash-preview',
        apiKey: '',
        baseUrl: '',
        temperature: 0.7,
        maxTokens: 4096,
        systemPrompt: '',
        createdAt: 10,
        updatedAt: 10,
      },
    ];

    const runtimeSettings: RuntimeSettings = {
      id: 'global',
      activeProfileId: 'missing',
    };

    expect(resolveActiveProfile(profiles, runtimeSettings).id).toBe('p1');
  });
});

describe('normalizeProfile', () => {
  it('normalizes profile baseUrl and preserves explicit profile names', () => {
    const profile = normalizeProfile({
      id: 'p1',
      name: 'OpenAI Prod',
      provider: 'openai',
      modelName: 'gpt-4o',
      baseUrl: 'https://api.openai.com/v1/',
    }, 100);

    expect(profile.baseUrl).toBe('https://api.openai.com/v1');
    expect(profile.name).toBe('OpenAI Prod');
  });
});
