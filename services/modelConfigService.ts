import { LLMProfile, LLMProvider, LLMSettings, RuntimeSettings } from '../types';

export const PROFILE_PRESETS: Record<LLMProvider, string[]> = {
  gemini: ['gemini-3-flash-preview', 'gemini-3-pro-preview', 'gemini-2.5-flash-latest'],
  openai: ['gpt-4o', 'gpt-4-turbo', 'gpt-3.5-turbo'],
  anthropic: ['claude-3-5-sonnet-20240620', 'claude-3-opus-20240229', 'claude-3-haiku-20240307'],
  ollama: ['llama3', 'mistral', 'gemma', 'codellama'],
};

const PROVIDER_LABELS: Record<LLMProvider, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  ollama: 'Ollama',
};

const DEFAULT_PROVIDER: LLMProvider = 'gemini';

const createProfileId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
};

const normalizeBaseUrl = (provider: LLMProvider, baseUrl?: string) => {
  const trimmed = (baseUrl ?? '').trim().replace(/\/$/, '');
  if (trimmed) return trimmed;
  return provider === 'ollama' ? 'http://localhost:11434' : '';
};

const resolveDefaultModel = (provider: LLMProvider, modelName?: string) => {
  const trimmed = modelName?.trim();
  if (trimmed) return trimmed;
  return PROFILE_PRESETS[provider][0];
};

const resolveProfileName = (provider: LLMProvider, name?: string) => {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  return `${PROVIDER_LABELS[provider]} Profile`;
};

export const normalizeProfile = (
  profile: Partial<LLMProfile> & Pick<LLMSettings, 'provider'>,
  now = Date.now(),
  previous?: LLMProfile
): LLMProfile => {
  const provider = profile.provider ?? previous?.provider ?? DEFAULT_PROVIDER;

  return {
    id: profile.id ?? previous?.id ?? createProfileId(),
    name: resolveProfileName(provider, profile.name ?? previous?.name),
    provider,
    apiKey: (profile.apiKey ?? previous?.apiKey ?? '').trim(),
    baseUrl: normalizeBaseUrl(provider, profile.baseUrl ?? previous?.baseUrl),
    modelName: resolveDefaultModel(provider, profile.modelName ?? previous?.modelName),
    temperature: profile.temperature ?? previous?.temperature ?? 0.7,
    maxTokens: profile.maxTokens ?? previous?.maxTokens ?? 4096,
    systemPrompt: profile.systemPrompt ?? previous?.systemPrompt ?? '',
    createdAt: previous?.createdAt ?? profile.createdAt ?? now,
    updatedAt: now,
  };
};

export const buildProfileDraft = (
  existingProfiles: LLMProfile[],
  provider: LLMProvider = DEFAULT_PROVIDER,
  now = Date.now()
): LLMProfile => {
  const similarCount = existingProfiles.filter(profile => profile.provider === provider).length;
  return normalizeProfile({
    id: createProfileId(),
    provider,
    name: similarCount === 0
      ? `${PROVIDER_LABELS[provider]} Profile`
      : `${PROVIDER_LABELS[provider]} Profile ${similarCount + 1}`,
    apiKey: '',
    baseUrl: provider === 'ollama' ? 'http://localhost:11434' : '',
    modelName: PROFILE_PRESETS[provider][0],
    temperature: 0.7,
    maxTokens: 4096,
    systemPrompt: '',
    createdAt: now,
  }, now);
};

export const buildDefaultProfile = (now = Date.now(), legacy?: Partial<LLMSettings>): LLMProfile => {
  const provider = legacy?.provider ?? DEFAULT_PROVIDER;
  return normalizeProfile({
    id: 'profile-default',
    name: legacy?.provider ? `${PROVIDER_LABELS[provider]} Default` : 'Aura Default',
    provider,
    apiKey: legacy?.apiKey,
    baseUrl: legacy?.baseUrl,
    modelName: legacy?.modelName,
    temperature: legacy?.temperature,
    maxTokens: legacy?.maxTokens,
    systemPrompt: legacy?.systemPrompt,
    createdAt: now,
  }, now);
};

const toLegacySettings = (
  settings?: Partial<LLMSettings> | RuntimeSettings | null
): Partial<LLMSettings> | undefined => {
  if (!settings) return undefined;
  if ('provider' in settings && 'modelName' in settings) {
    return settings;
  }
  return undefined;
};

export const migrateLegacySettings = (
  legacy?: Partial<LLMSettings> | RuntimeSettings | null,
  now = Date.now()
) => {
  const profile = buildDefaultProfile(now, toLegacySettings(legacy));
  return {
    runtimeSettings: {
      id: 'global' as const,
      activeProfileId: profile.id,
    },
    profiles: [profile],
  };
};

export const resolveActiveProfile = (
  profiles: LLMProfile[],
  runtimeSettings?: RuntimeSettings | null
): LLMProfile => {
  if (profiles.length === 0) {
    return buildDefaultProfile();
  }

  if (!runtimeSettings?.activeProfileId) {
    return profiles[0];
  }

  return profiles.find(profile => profile.id === runtimeSettings.activeProfileId) ?? profiles[0];
};
