# Aura IDE Professionalization Round 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete Aura's core IDE loop with a true inspector, prompt preview, and output workbench while preserving the existing elegant minimal visual style.

**Architecture:** Keep `App.tsx` responsible for per-tab runtime execution state and keep `PrismEditor.tsx` focused on rendering editor UI plus a compact bottom workbench. Extract pure editor helper functions into a dedicated service so section parsing, lint summaries, and MuseAir navigation can be test-driven outside the React UI.

**Tech Stack:** React 19, TypeScript, Dexie, Vitest, Vite

---

### Task 1: Add pure editor workbench helpers

**Files:**
- Create: `d:/CodeSpace/AIPrompt/aura/services/editorWorkbench.ts`
- Test: `d:/CodeSpace/AIPrompt/aura/tests/editor-workbench.test.ts`

- [ ] **Step 1: Write the failing test**
- [ ] **Step 2: Run test to verify it fails**
- [ ] **Step 3: Implement section parsing, line mapping, lint summary, and palette navigation helpers**
- [ ] **Step 4: Run test to verify it passes**

### Task 2: Connect per-tab runtime output state

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/App.tsx`

- [ ] **Step 1: Add runtime state for resolved prompt, output, running, and errors**
- [ ] **Step 2: Update run flow to populate runtime state before and after execution**
- [ ] **Step 3: Keep existing toast feedback as secondary confirmation**

### Task 3: Rebuild PrismEditor workbench

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/components/PrismEditor.tsx`
- Modify: `d:/CodeSpace/AIPrompt/aura/types.ts` (only if a small shared runtime type is useful)

- [ ] **Step 1: Replace fake simulator toggle with compact workbench tabs**
- [ ] **Step 2: Render Inspector, Preview, and Output tabs**
- [ ] **Step 3: Use helper functions for section navigation and lint summary**
- [ ] **Step 4: Resolve preview text from current variables**

### Task 4: Tighten MuseAir interaction flow

**Files:**
- Modify: `d:/CodeSpace/AIPrompt/aura/components/MuseAir.tsx`
- Modify: `d:/CodeSpace/AIPrompt/aura/services/editorWorkbench.ts`
- Test: `d:/CodeSpace/AIPrompt/aura/tests/editor-workbench.test.ts`

- [ ] **Step 1: Add safe keyboard index navigation helper coverage**
- [ ] **Step 2: Fix empty-result arrow handling**
- [ ] **Step 3: Add `Cmd/Ctrl+Enter` run in fill mode**
- [ ] **Step 4: Make result close behavior truthful and add live filled preview**

### Task 5: Verify the round

**Files:**
- Verify only

- [ ] **Step 1: Run `npm run test:run`**
- [ ] **Step 2: Run `npm run build`**
- [ ] **Step 3: Confirm the IDE loop is now `write -> inspect -> preview -> run -> see result`**
