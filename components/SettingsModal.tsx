import React, { useEffect, useState } from 'react';
import { LLMProfile, LLMProvider, RuntimeSettings } from '../types';
import { db } from '../services/db';
import {
  PROFILE_PRESETS,
  buildProfileDraft,
  migrateLegacySettings,
  normalizeProfile,
  resolveActiveProfile,
} from '../services/modelConfigService';
import { testModelProfile } from '../services/llmService';
import { notifyModelSettingsUpdated } from '../services/runtimeEvents';
import {
  Settings,
  Save,
  Zap,
  Terminal,
  Eye,
  EyeOff,
  Activity,
  GoogleLogo,
  OpenAILogo,
  AnthropicLogo,
  OllamaLogo,
  Check,
  Trash,
  Plus,
} from './Icons';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTheme: string;
  onSetTheme: (theme: string) => void;
}

const THEMES = [
  { id: 'bg-noise', label: 'Noise', preview: 'bg-[#2a2a2a] bg-noise' },
  { id: 'bg-pure', label: 'Pure', preview: 'bg-[#050508] border border-neon-blue/30' },
  { id: 'bg-midnight', label: 'Midnight', preview: 'bg-black border border-white/20' },
];

const providerTone = (provider: LLMProvider) => {
  switch (provider) {
    case 'gemini':
      return 'text-blue-400 border-blue-500/30 bg-blue-500/10';
    case 'openai':
      return 'text-green-400 border-green-500/30 bg-green-500/10';
    case 'anthropic':
      return 'text-orange-300 border-orange-500/30 bg-orange-500/10';
    case 'ollama':
      return 'text-gray-200 border-white/20 bg-white/10';
  }
};

const renderProviderIcon = (provider: LLMProvider, className = 'w-4 h-4') => {
  switch (provider) {
    case 'gemini':
      return <GoogleLogo className={className} />;
    case 'openai':
      return <OpenAILogo className={className} />;
    case 'anthropic':
      return <AnthropicLogo className={className} />;
    case 'ollama':
      return <OllamaLogo className={className} />;
  }
};

const sortProfiles = (profiles: LLMProfile[]) => {
  return [...profiles].sort((left, right) => right.updatedAt - left.updatedAt);
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  currentTheme,
  onSetTheme,
}) => {
  const [profiles, setProfiles] = useState<LLMProfile[]>([]);
  const [runtimeSettings, setRuntimeSettings] = useState<RuntimeSettings | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [draftProfile, setDraftProfile] = useState<LLMProfile | null>(null);
  const [isDraftNew, setIsDraftNew] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'failed'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [originalTheme, setOriginalTheme] = useState(currentTheme);

  useEffect(() => {
    if (!isOpen) return;

    const load = async () => {
      let loadedProfiles = await db.modelProfiles.orderBy('updatedAt').reverse().toArray();
      let loadedRuntime = await db.settings.get('global');

      if (loadedProfiles.length === 0 || !loadedRuntime?.activeProfileId) {
        const migrated = migrateLegacySettings(loadedRuntime, Date.now());
        await db.modelProfiles.bulkPut(migrated.profiles);
        await db.settings.put(migrated.runtimeSettings);
        loadedProfiles = migrated.profiles;
        loadedRuntime = migrated.runtimeSettings;
      }

      const activeProfile = resolveActiveProfile(loadedProfiles, loadedRuntime);
      setProfiles(sortProfiles(loadedProfiles));
      setRuntimeSettings(loadedRuntime);
      setSelectedProfileId(activeProfile.id);
      setDraftProfile({ ...activeProfile });
      setIsDraftNew(false);
      setTestStatus('idle');
      setErrorMessage(null);
      setShowApiKey(false);
      setOriginalTheme(currentTheme);
    };

    load();
  }, [isOpen, currentTheme]);

  const handleClose = () => {
    onSetTheme(originalTheme);
    onClose();
  };

  const handleSelectProfile = (profileId: string) => {
    const cleanedProfiles = isDraftNew && draftProfile
      ? profiles.filter(profile => profile.id !== draftProfile.id)
      : profiles;
    const nextProfile = cleanedProfiles.find(profile => profile.id === profileId);
    if (!nextProfile) return;

    if (cleanedProfiles !== profiles) {
      setProfiles(cleanedProfiles);
    }
    setSelectedProfileId(profileId);
    setDraftProfile({ ...nextProfile });
    setIsDraftNew(false);
    setTestStatus('idle');
    setErrorMessage(null);
    setShowApiKey(false);
  };

  const handleDraftChange = (changes: Partial<LLMProfile>) => {
    setDraftProfile(prev => (prev ? { ...prev, ...changes } : prev));
    setTestStatus('idle');
    setErrorMessage(null);
  };

  const handleProviderChange = (provider: LLMProvider) => {
    if (!draftProfile) return;

    const currentIsOllama = draftProfile.provider === 'ollama';
    handleDraftChange({
      provider,
      modelName: PROFILE_PRESETS[provider][0],
      baseUrl: provider === 'ollama'
        ? draftProfile.baseUrl || 'http://localhost:11434'
        : currentIsOllama
          ? ''
          : draftProfile.baseUrl,
    });
  };

  const handleCreateProfile = () => {
    const cleanedProfiles = isDraftNew && draftProfile
      ? profiles.filter(profile => profile.id !== draftProfile.id)
      : profiles;
    const newProfile = buildProfileDraft(cleanedProfiles, draftProfile?.provider ?? 'gemini');
    setProfiles([newProfile, ...cleanedProfiles.filter(profile => profile.id !== newProfile.id)]);
    setSelectedProfileId(newProfile.id);
    setDraftProfile(newProfile);
    setIsDraftNew(true);
    setTestStatus('idle');
    setErrorMessage(null);
    setShowApiKey(false);
  };

  const handleSaveProfile = async () => {
    if (!draftProfile) return;

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const previousProfile = profiles.find(profile => profile.id === draftProfile.id);
      const nextProfile = normalizeProfile(draftProfile, Date.now(), previousProfile);
      let shouldNotifyRuntime = runtimeSettings?.activeProfileId === nextProfile.id;
      await db.modelProfiles.put(nextProfile);

      const nextProfiles = sortProfiles([
        ...profiles.filter(profile => profile.id !== nextProfile.id),
        nextProfile,
      ]);

      setProfiles(nextProfiles);
      setSelectedProfileId(nextProfile.id);
      setDraftProfile({ ...nextProfile });
      setIsDraftNew(false);

      if (!runtimeSettings?.activeProfileId) {
        const nextRuntime = { id: 'global' as const, activeProfileId: nextProfile.id };
        await db.settings.put(nextRuntime);
        setRuntimeSettings(nextRuntime);
        shouldNotifyRuntime = true;
      }

      if (shouldNotifyRuntime) {
        notifyModelSettingsUpdated();
      }
    } catch (error: any) {
      setErrorMessage(error.message || 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetDefault = async () => {
    if (!draftProfile) return;

    const nextRuntime = { id: 'global' as const, activeProfileId: draftProfile.id };
    await db.settings.put(nextRuntime);
    setRuntimeSettings(nextRuntime);
    notifyModelSettingsUpdated();
  };

  const handleDeleteProfile = async () => {
    if (!draftProfile) return;

    if (profiles.length <= 1) {
      setErrorMessage('At least one model profile is required.');
      return;
    }

    const remainingProfiles = profiles.filter(profile => profile.id !== draftProfile.id);
    const nextSelected = remainingProfiles[0];

    if (!isDraftNew) {
      await db.modelProfiles.delete(draftProfile.id);
    }

    let nextRuntime = runtimeSettings;
    const shouldNotifyRuntime = runtimeSettings?.activeProfileId === draftProfile.id;
    if (runtimeSettings?.activeProfileId === draftProfile.id) {
      nextRuntime = { id: 'global' as const, activeProfileId: nextSelected.id };
      await db.settings.put(nextRuntime);
    }

    setProfiles(remainingProfiles);
    setRuntimeSettings(nextRuntime ?? { id: 'global', activeProfileId: nextSelected.id });
    setSelectedProfileId(nextSelected.id);
    setDraftProfile({ ...nextSelected });
    setIsDraftNew(false);
    setTestStatus('idle');
    setErrorMessage(null);

    if (shouldNotifyRuntime) {
      notifyModelSettingsUpdated();
    }
  };

  const handleTestConnection = async () => {
    if (!draftProfile) return;

    setTestStatus('testing');
    setErrorMessage(null);

    try {
      const previousProfile = profiles.find(profile => profile.id === draftProfile.id);
      const profileToTest = normalizeProfile(draftProfile, Date.now(), previousProfile);
      const result = await testModelProfile(profileToTest);
      if (result && !result.startsWith('Error')) {
        setTestStatus('success');
        return;
      }

      setTestStatus('failed');
      setErrorMessage(result || 'Unknown error');
    } catch (error: any) {
      setTestStatus('failed');
      setErrorMessage(error.message || 'Connection failed');
    }
  };

  if (!isOpen || !draftProfile) return null;

  const activeDefaultId = runtimeSettings?.activeProfileId;
  const isDraftDefault = draftProfile.id === activeDefaultId;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-md" onClick={handleClose} />

      <div className="relative w-[980px] bg-[#1e1e24] border border-white/10 rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 flex flex-col max-h-[92vh]">
        <div className="h-16 border-b border-white/10 flex items-center px-8 bg-black/20 shrink-0">
          <div className="flex items-center gap-3 text-white">
            <div className="p-2 bg-neon-purple/20 rounded-lg border border-neon-purple/30">
              <Settings className="w-5 h-5 text-neon-purple" />
            </div>
            <div>
              <span className="font-bold text-lg block leading-none">Model Center</span>
              <span className="text-[10px] text-gray-500 font-mono uppercase tracking-wider">
                Global Runtime Profiles
              </span>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-8 space-y-8">
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-gray-500 uppercase tracking-widest">
              <Eye className="w-3 h-3" /> Visual Interface
            </div>
            <div className="grid grid-cols-3 gap-4">
              {THEMES.map(theme => (
                <button
                  key={theme.id}
                  onMouseEnter={() => onSetTheme(theme.id)}
                  onMouseLeave={() => onSetTheme(originalTheme)}
                  onClick={() => {
                    setOriginalTheme(theme.id);
                    onSetTheme(theme.id);
                  }}
                  className={`h-16 rounded-xl border flex flex-col items-center justify-center gap-2 transition-all relative overflow-hidden group ${
                    currentTheme === theme.id
                      ? 'border-neon-blue shadow-[0_0_15px_rgba(0,234,255,0.15)] bg-white/5'
                      : 'border-white/10 bg-white/5 hover:border-white/30'
                  }`}
                >
                  <div className={`w-full h-full absolute inset-0 opacity-20 ${theme.preview}`} />
                  <span className={`text-xs font-bold relative z-10 ${
                    currentTheme === theme.id ? 'text-neon-blue' : 'text-gray-400 group-hover:text-white'
                  }`}>
                    {theme.label}
                  </span>
                  {currentTheme === theme.id && (
                    <div className="absolute top-2 right-2 w-2 h-2 bg-neon-blue rounded-full shadow-[0_0_5px_rgba(0,234,255,1)]" />
                  )}
                </button>
              ))}
            </div>
          </section>

          <div className="h-px bg-white/5 w-full" />

          <section className="space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-500 uppercase tracking-widest">
                <Zap className="w-3 h-3" /> Model Profiles
              </div>
              <button
                onClick={handleCreateProfile}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-white/10 bg-white/5 text-[11px] font-bold text-gray-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                New Profile
              </button>
            </div>

            <div className="grid grid-cols-[280px_minmax(0,1fr)] gap-6 min-h-[430px]">
              <div className="rounded-2xl border border-white/10 bg-black/20 p-3 flex flex-col">
                <div className="text-[10px] uppercase tracking-[0.28em] text-gray-500 px-2 pb-3">
                  Config Vault
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                  {profiles.map(profile => {
                    const isSelected = profile.id === selectedProfileId;
                    const isDefault = profile.id === activeDefaultId;

                    return (
                      <button
                        key={profile.id}
                        onClick={() => handleSelectProfile(profile.id)}
                        className={`w-full text-left rounded-xl border px-3 py-3 transition-all ${
                          isSelected
                            ? 'border-neon-blue/40 bg-neon-blue/10 shadow-[0_0_20px_rgba(0,234,255,0.08)]'
                            : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className={`p-1.5 rounded-lg border shrink-0 ${providerTone(profile.provider)}`}>
                              {renderProviderIcon(profile.provider, 'w-3.5 h-3.5')}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{profile.name}</div>
                              <div className="text-[10px] text-gray-500 font-mono truncate">{profile.modelName}</div>
                            </div>
                          </div>
                          {isDefault && (
                            <div className="px-2 py-1 rounded-full bg-neon-blue/10 text-neon-blue text-[9px] font-bold uppercase tracking-wider">
                              Default
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/20 overflow-hidden">
                <div className="border-b border-white/10 bg-black/20 px-6 py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-xl border ${providerTone(draftProfile.provider)}`}>
                        {renderProviderIcon(draftProfile.provider, 'w-4 h-4')}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{draftProfile.name}</div>
                        <div className="text-[10px] text-gray-500 font-mono uppercase tracking-wider">
                          {draftProfile.provider} / {draftProfile.modelName}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isDraftDefault ? (
                      <div className="px-3 py-1.5 rounded-full bg-neon-blue/10 text-neon-blue text-[10px] font-bold uppercase tracking-wider">
                        Active Default
                      </div>
                    ) : (
                      <button
                        onClick={handleSetDefault}
                        disabled={isDraftNew}
                        className={`px-3 py-1.5 rounded-full border text-[10px] font-bold uppercase tracking-wider transition-colors ${
                          isDraftNew
                            ? 'border-white/10 bg-white/5 text-gray-500 cursor-not-allowed'
                            : 'border-neon-blue/30 bg-neon-blue/10 text-neon-blue hover:bg-neon-blue/15'
                        }`}
                      >
                        {isDraftNew ? 'Save Before Default' : 'Set Default'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Profile Name</label>
                    <input
                      value={draftProfile.name}
                      onChange={e => handleDraftChange({ name: e.target.value })}
                      className="w-full bg-[#131318] border border-white/10 rounded-lg px-3 py-2.5 text-white focus:border-neon-purple outline-none text-xs transition-colors focus:bg-black"
                      placeholder="e.g. OpenAI Production"
                    />
                  </div>

                  <div className="space-y-3">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Provider</label>
                    <div className="grid grid-cols-4 gap-3">
                      {(['gemini', 'openai', 'anthropic', 'ollama'] as LLMProvider[]).map(provider => {
                        const isActive = draftProfile.provider === provider;
                        return (
                          <button
                            key={provider}
                            onClick={() => handleProviderChange(provider)}
                            className={`flex flex-col items-center justify-center gap-2 py-3 rounded-xl border transition-all ${
                              isActive
                                ? providerTone(provider)
                                : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10 hover:text-white'
                            }`}
                          >
                            {renderProviderIcon(provider, 'w-5 h-5')}
                            <span className="text-[10px] font-bold uppercase tracking-wider">{provider}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Model ID</label>
                    <div className="relative">
                      <input
                        list={`models-${draftProfile.id}`}
                        value={draftProfile.modelName}
                        onChange={e => handleDraftChange({ modelName: e.target.value })}
                        className="w-full bg-[#131318] border border-white/10 rounded-lg px-3 py-2.5 text-white focus:border-neon-purple outline-none text-xs font-mono transition-colors focus:bg-black"
                        placeholder="Select or type model ID..."
                      />
                      <datalist id={`models-${draftProfile.id}`}>
                        {PROFILE_PRESETS[draftProfile.provider].map(model => (
                          <option key={model} value={model} />
                        ))}
                      </datalist>
                      <div className="absolute right-3 top-2.5 pointer-events-none opacity-50">
                        <Terminal className="w-3.5 h-3.5" />
                      </div>
                    </div>
                  </div>

                  <div className={`grid gap-4 ${draftProfile.provider === 'ollama' ? 'grid-cols-1' : 'grid-cols-2'}`}>
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                        {draftProfile.provider === 'ollama' ? 'Host' : 'API Key'}
                      </label>
                      <div className="relative">
                        <input
                          type={draftProfile.provider === 'ollama' || showApiKey ? 'text' : 'password'}
                          value={draftProfile.provider === 'ollama' ? (draftProfile.baseUrl || 'http://localhost:11434') : (draftProfile.apiKey || '')}
                          onChange={e => draftProfile.provider === 'ollama'
                            ? handleDraftChange({ baseUrl: e.target.value })
                            : handleDraftChange({ apiKey: e.target.value })}
                          className="w-full bg-[#131318] border border-white/10 rounded-lg pl-3 pr-8 py-2.5 text-white focus:border-neon-purple outline-none text-xs font-mono transition-colors focus:bg-black"
                          placeholder={draftProfile.provider === 'ollama' ? 'http://localhost:11434' : 'sk-...'}
                        />
                        {draftProfile.provider !== 'ollama' && (
                          <button
                            onClick={() => setShowApiKey(prev => !prev)}
                            className="absolute right-2 top-2.5 text-gray-500 hover:text-white"
                          >
                            {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>

                    {draftProfile.provider !== 'ollama' && (
                      <div className="space-y-2">
                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Base URL (Proxy)</label>
                        <input
                          value={draftProfile.baseUrl || ''}
                          onChange={e => handleDraftChange({ baseUrl: e.target.value })}
                          className="w-full bg-[#131318] border border-white/10 rounded-lg px-3 py-2.5 text-white focus:border-neon-purple outline-none text-xs font-mono transition-colors focus:bg-black placeholder-gray-700"
                          placeholder="Optional (https://proxy.example.com/v1)"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Temperature</label>
                        <span className="text-[10px] font-mono text-neon-blue">{draftProfile.temperature ?? 0.7}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="2"
                        step="0.1"
                        value={draftProfile.temperature ?? 0.7}
                        onChange={e => handleDraftChange({ temperature: parseFloat(e.target.value) })}
                        className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-neon-blue"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Max Tokens</label>
                      <input
                        type="number"
                        value={draftProfile.maxTokens ?? 4096}
                        onChange={e => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          handleDraftChange({ maxTokens: Number.isFinite(parsed) ? parsed : 4096 });
                        }}
                        className="w-full bg-[#131318] border border-white/10 rounded-lg px-3 py-2.5 text-white focus:border-neon-purple outline-none text-xs font-mono transition-colors focus:bg-black"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-2">
                      <Terminal className="w-3 h-3" /> System Persona
                    </label>
                    <textarea
                      value={draftProfile.systemPrompt || ''}
                      onChange={e => handleDraftChange({ systemPrompt: e.target.value })}
                      className="w-full h-24 bg-[#131318] border border-white/10 rounded-lg p-3 text-xs font-mono text-gray-300 focus:border-neon-purple outline-none resize-none placeholder-gray-700"
                      placeholder="e.g. You are a Senior React Engineer. Always output concise code."
                    />
                  </div>

                  {errorMessage && (
                    <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-[11px] text-red-300">
                      {errorMessage}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="bg-black/30 border-t border-white/10 p-6 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              onClick={handleDeleteProfile}
              className="flex items-center gap-2 text-red-300 hover:text-red-200 text-xs px-4 py-2 rounded-lg border border-red-500/15 hover:border-red-500/25 hover:bg-red-500/10 transition-colors"
            >
              <Trash className="w-3.5 h-3.5" />
              Delete
            </button>

            <button
              onClick={handleTestConnection}
              className={`px-4 py-2 rounded-lg border transition-all flex items-center gap-2 text-xs font-bold ${
                testStatus === 'success'
                  ? 'bg-green-500/10 border-green-500/30 text-green-400'
                  : testStatus === 'failed'
                    ? 'bg-red-500/10 border-red-500/30 text-red-300'
                    : 'bg-white/5 border-white/10 hover:bg-white/10 text-gray-300'
              }`}
            >
              {testStatus === 'testing'
                ? <span className="animate-spin w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full" />
                : testStatus === 'success'
                  ? <Check className="w-3.5 h-3.5" />
                  : <Activity className="w-3.5 h-3.5" />}
              Test Connection
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleClose}
              className="text-gray-400 hover:text-white text-xs px-4 py-2 font-medium transition-colors"
            >
              Close
            </button>
            <button
              onClick={handleSaveProfile}
              className="bg-neon-blue text-black px-8 py-2.5 rounded-lg text-xs font-bold shadow-[0_0_20px_rgba(0,234,255,0.3)] hover:shadow-[0_0_30px_rgba(0,234,255,0.5)] hover:scale-[1.02] transition-all flex items-center gap-2"
            >
              {isSaving ? (
                <span className="animate-spin w-3 h-3 border-2 border-black border-t-transparent rounded-full" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {isDraftNew ? 'Create Profile' : 'Save Profile'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
