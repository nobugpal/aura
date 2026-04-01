# Model Config Center V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Aura's single global Gateway setting with a lightweight multi-profile model configuration center that lets users save multiple profiles and switch one global default profile.

**Architecture:** Introduce a first-class `LLMProfile` model plus a minimal runtime setting that stores the active global profile id. Keep llmService consuming a resolved effective settings object, while SettingsModal adopts the approved "Minimal Vault" layout with a left profile list and a right detail panel. Migrate legacy single-config data into a default profile so existing users are preserved.

**Tech Stack:** React 19, TypeScript, Dexie, Vitest, Vite

---

### Task 1: Define profile and runtime setting models

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/types.ts`
- Create: `d:/CodeSpace/AIPrompt/aura/services/modelConfigService.ts`
- Test: `d:/CodeSpace/AIPrompt/aura/tests/model-config-service.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it('migrates a legacy global config into one active profile', () => {
  const result = migrateLegacySettings({
    id: 'global',
    provider: 'openai',
    modelName: 'gpt-4o',
  }, 100);

  expect(result.runtimeSettings.activeProfileId).toBe(result.profiles[0].id);
  expect(result.profiles[0].provider).toBe('openai');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- tests/model-config-service.test.ts`
Expected: FAIL because the new model config service does not exist.

- [ ] **Step 3: Write minimal implementation**

Add:
- `LLMProfile`
- `RuntimeSettings`
- pure helpers for migration, normalization, and active profile resolution

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- tests/model-config-service.test.ts`
Expected: PASS.

### Task 2: Add persistence and migration

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/services/db.ts`
- Modify: `d:/CodeSpace/AIPrompt/aura/services/modelConfigService.ts`
- Test: `d:/CodeSpace/AIPrompt/aura/tests/model-config-service.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
it('falls back to the first available profile when the active id is missing', () => {
  expect(resolveActiveProfile([
    { id: 'p1', name: 'Gemini Fast', provider: 'gemini', modelName: 'gemini-3-flash-preview' }
  ], { id: 'global', activeProfileId: 'missing' }).id).toBe('p1');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- tests/model-config-service.test.ts`
Expected: FAIL until active-profile resolution exists.

- [ ] **Step 3: Write minimal implementation**

Add Dexie v2 stores and legacy upgrade logic:
- keep `settings` for runtime settings
- add `modelProfiles`
- seed new installs with one default profile and one active profile id

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- tests/model-config-service.test.ts`
Expected: PASS.

### Task 3: Resolve active profile in llmService

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/services/llmService.ts`
- Modify: `d:/CodeSpace/AIPrompt/aura/components/PrismEditor.tsx`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- tests/model-config-service.test.ts`
Expected: FAIL until normalization is implemented.

- [ ] **Step 3: Write minimal implementation**

Update llmService to:
- resolve the active profile through the new service
- accept an optional settings override for connection tests
- keep the rest of the call path unchanged

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- tests/model-config-service.test.ts`
Expected: PASS.

### Task 4: Build the Minimal Vault settings UI

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/components/SettingsModal.tsx`
- Modify: `d:/CodeSpace/AIPrompt/aura/App.tsx` (only if settings modal props need small adjustments)

- [ ] **Step 1: Define the UI behavior**

The modal should support:
- profile list on the left
- selected profile detail on the right
- new profile
- save profile
- set as default
- delete profile
- test connection

- [ ] **Step 2: Implement the minimal UI**

Preserve Aura style:
- dark glass surfaces
- compact typography
- restrained neon accents
- avoid dashboard heaviness

- [ ] **Step 3: Verify manually and with build**

Confirm:
- switching profile updates detail panel
- saving persists edits
- default badge updates correctly
- deleting the active profile reassigns default safely

### Task 5: Verify and update docs

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/README.md` (if needed)
- Modify: `d:/CodeSpace/AIPrompt/aura/FUNCTIONAL_DESIGN.md` (if needed)

- [ ] **Step 1: Run full verification**

Run:
- `npm run test:run`
- `npm run build`

Expected:
- tests pass
- build passes

- [ ] **Step 2: Update product language**

Document that Aura now supports:
- multiple saved model profiles
- one global active default profile
- profile-based connection testing

Document that Aura still does not support:
- per-prompt model binding
- provider model auto-discovery
- advanced runtime picker in editor or MuseAir
