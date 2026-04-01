import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMock = vi.hoisted(() => {
  const state = {
    profiles: [] as any[],
    runtimeSettings: undefined as any,
  };

  return {
    state,
    bulkPut: vi.fn(async (profiles: any[]) => {
      state.profiles = profiles;
    }),
    settingsPut: vi.fn(async (settings: any) => {
      state.runtimeSettings = settings;
    }),
  };
});

vi.mock('../services/db', () => ({
  db: {
    modelProfiles: {
      orderBy: vi.fn(() => ({
        reverse: () => ({
          toArray: async () => dbMock.state.profiles,
        }),
      })),
      bulkPut: dbMock.bulkPut,
    },
    settings: {
      get: vi.fn(async () => dbMock.state.runtimeSettings),
      put: dbMock.settingsPut,
    },
  },
}));

import { getSettings } from '../services/llmService';

describe('getSettings', () => {
  beforeEach(() => {
    dbMock.state.profiles = [];
    dbMock.state.runtimeSettings = undefined;
    dbMock.bulkPut.mockClear();
    dbMock.settingsPut.mockClear();
  });

  it('preserves legacy global settings when profiles are missing', async () => {
    dbMock.state.runtimeSettings = {
      id: 'global',
      provider: 'openai',
      apiKey: 'sk-test-key',
      baseUrl: 'https://proxy.example.com/v1',
      modelName: 'gpt-4o',
      temperature: 0.2,
      maxTokens: 2048,
      systemPrompt: 'Be precise.',
    };

    const settings = await getSettings();

    expect(settings).toMatchObject({
      provider: 'openai',
      apiKey: 'sk-test-key',
      baseUrl: 'https://proxy.example.com/v1',
      modelName: 'gpt-4o',
      temperature: 0.2,
      maxTokens: 2048,
      systemPrompt: 'Be precise.',
    });
    expect(dbMock.bulkPut).toHaveBeenCalledWith([
      expect.objectContaining({
        provider: 'openai',
        apiKey: 'sk-test-key',
        baseUrl: 'https://proxy.example.com/v1',
        modelName: 'gpt-4o',
      }),
    ]);
    expect(dbMock.settingsPut).toHaveBeenCalledWith({
      id: 'global',
      activeProfileId: 'profile-default',
    });
  });
});
