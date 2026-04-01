# Variable System V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a lightweight first-class variable system to Aura so prompt variables can be detected, saved with defaults, surfaced elegantly in the editor, and prefilled in MuseAir before copy/run.

**Architecture:** Keep Aura's existing `{{variable}}` syntax and add a small structured metadata layer on `Prompt` and `EditorTab`. Centralize extraction, merge, and resolution logic in a focused utility module so save flow, editor UI, and MuseAir all use the same rules. Avoid heavyweight schema editors, Jinja support, or modal-heavy UX in this version.

**Tech Stack:** React 19, TypeScript, Dexie, Vitest, Vite

---

### Task 1: Define the Variable Domain Model

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/types.ts`
- Test: `d:/CodeSpace/AIPrompt/aura/tests/variable-system.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
it('builds structured prompt variables from template content', () => {
  expect(
    syncPromptVariables('# Task\nWrite for {{ audience }} on {{date}}', [])
  ).toEqual([
    { name: 'audience', defaultValue: '', source: 'detected' },
    { name: 'date', defaultValue: '', source: 'system' },
  ]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- tests/variable-system.test.ts`
Expected: FAIL because `syncPromptVariables` and the new variable types do not exist yet.

- [ ] **Step 3: Write minimal implementation**

Add `PromptVariable` plus optional `variables` fields on `Prompt` and `EditorTab`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- tests/variable-system.test.ts`
Expected: PASS for the new domain model behavior.

### Task 2: Build Shared Variable Utilities

**Files:**
- Create: `d:/CodeSpace/AIPrompt/aura/services/variableSystem.ts`
- Test: `d:/CodeSpace/AIPrompt/aura/tests/variable-system.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it('preserves saved defaults when variables are re-detected', () => {
  const merged = syncPromptVariables('Hi {{name}} from {{company}}', [
    { name: 'name', defaultValue: 'Ada', source: 'detected' },
  ]);

  expect(merged).toEqual([
    { name: 'name', defaultValue: 'Ada', source: 'detected' },
    { name: 'company', defaultValue: '', source: 'detected' },
  ]);
});

it('resolves user, default, and system values into final text', async () => {
  const result = await resolvePromptVariables({
    content: 'Hello {{name}} {{date}} {{clipboard}}',
    variables: [
      { name: 'name', defaultValue: 'Ada', source: 'detected' },
      { name: 'date', defaultValue: '', source: 'system' },
      { name: 'clipboard', defaultValue: '', source: 'system' },
    ],
    values: { name: 'Grace' },
    clipboardText: 'snippet',
    now: new Date('2026-03-24T10:00:00Z'),
  });

  expect(result).toContain('Grace');
  expect(result).toContain('snippet');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- tests/variable-system.test.ts`
Expected: FAIL because the merge and resolve helpers are missing.

- [ ] **Step 3: Write minimal implementation**

Implement extraction, system-variable detection, metadata merge, and content resolution helpers.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- tests/variable-system.test.ts`
Expected: PASS.

### Task 3: Persist Variables on Save

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/services/workspaceUtils.ts`
- Modify: `d:/CodeSpace/AIPrompt/aura/tests/workspace-utils.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
it('syncs structured variables into saved prompts without losing defaults', () => {
  const savedPrompt = buildSavedPrompt({
    tab: {
      id: 'prompt-1',
      title: 'Prompt',
      content: 'Hi {{name}}',
      isDirty: true,
      originalPromptId: 'prompt-1',
      variables: [{ name: 'name', defaultValue: 'Ada', source: 'detected' }],
    },
    existingPrompt: {
      ...existingPrompt,
      variables: [{ name: 'name', defaultValue: 'Ada', source: 'detected' }],
    },
    now: 999,
  });

  expect(savedPrompt.variables?.[0].defaultValue).toBe('Ada');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- tests/workspace-utils.test.ts`
Expected: FAIL because saved prompts do not yet include structured variables.

- [ ] **Step 3: Write minimal implementation**

Use the shared variable sync helper inside `buildSavedPrompt`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- tests/workspace-utils.test.ts`
Expected: PASS.

### Task 4: Wire Editor and MuseAir

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/App.tsx`
- Modify: `d:/CodeSpace/AIPrompt/aura/components/PrismEditor.tsx`
- Modify: `d:/CodeSpace/AIPrompt/aura/components/MuseAir.tsx`

- [ ] **Step 1: Write the failing tests or behavior checks**

Use utility-level tests as the executable safety net, then verify manually that:
- Editor shows detected variables as slim chips with inline default values.
- Saving a prompt preserves edited defaults.
- MuseAir prefills saved defaults and auto-resolves system variables.

- [ ] **Step 2: Implement minimal UI wiring**

Store variables per tab, derive active variables from the content and saved metadata, and add a compact variable strip below the toolbar.

- [ ] **Step 3: Verify behavior**

Run the app locally or rely on build + tests, then manually inspect the editor and MuseAir paths if needed.

### Task 5: Verify and Document

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/README.md` (optional, only if feature notes are needed)
- Modify: `d:/CodeSpace/AIPrompt/aura/FUNCTIONAL_DESIGN.md` (optional, only if roadmap/current-state needs refresh)

- [ ] **Step 1: Run full verification**

Run:
- `npm run test:run`
- `npm run build`

Expected:
- All tests pass.
- Vite build passes without new errors.

- [ ] **Step 2: Summarize scope honestly**

Call out that Variable System V1 supports:
- Auto-detection from `{{variable}}`
- Saved defaults
- System variables (`date`, `time`, `clipboard`)
- MuseAir prefill and final resolution

Call out that it does not yet support:
- Advanced variable typing
- Validation rules
- Jinja templates
- Version history
