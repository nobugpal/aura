# Aura IDE Round 2 Design

**Status:** Approved in chat for implementation

**Goal**

Make Aura's IDE feel more complete and more trustworthy by adding cancellable execution, reusable runtime history, real prompt version diffs, and a more professional variable panel without sacrificing the product's elegant minimal sci-tech character.

**Product Direction**

This round should feel closer to a premium desktop tool:

- calm, precise, and Mac-like rather than dashboard-heavy
- editor-first, with support surfaces staying quiet until needed
- powerful enough for iteration and inspection without exposing unnecessary configuration noise

Aura should look more capable, not more crowded.

**Scope**

- Add cancellable execution for IDE runs
- Add per-tab output history with compact metadata and easy replay inspection
- Add real prompt version snapshots on save plus a version diff workbench
- Upgrade the variable panel into a more professional metadata editor

**Non-Goals**

- No full terminal emulator or sandbox runtime
- No Git integration or external file diffing
- No per-prompt model binding in this round
- No heavyweight schema builder for variables
- No visual redesign that breaks Aura's current style language

## Interaction Design

### 1. Run Cancel

Execution should stop feeling irreversible:

- when a run is active, the primary `Run` action becomes `Cancel`
- `Cmd/Ctrl + Enter` should also cancel if a run is already in flight
- cancellation should feel intentional and immediate, with status changing to `Cancelled`
- the user should still be able to inspect the resolved prompt that was sent

Cancellation should be treated as a neutral action, not an error.

### 2. Output History

The output workbench should evolve from a single transient result into a compact session timeline:

- each completed or cancelled run becomes a history entry
- entries show status, timestamp, duration, and model name
- selecting a history entry swaps the detail pane to that run
- the newest run should be auto-selected

The history list must stay visually restrained, more like a native sidebar list than a log console.

### 3. Version Diff

Aura already has `PromptVersion` types. Round 2 should turn that into a real workflow:

- every meaningful save creates a prompt snapshot
- saving unchanged content must not create duplicate versions
- the workbench gains a `Versions` view
- selecting a version compares it against the current editor content
- the diff should be line-based, readable, and quiet

This should feel like a lightweight authoring timeline, not a source-control client.

### 4. Variable Panel Professionalization

Variables should become first-class prompt inputs rather than anonymous tokens:

- preserve the current lightweight top strip, but make it more informative
- in the inspector area, each variable should expose:
  - name
  - source
  - input type
  - label
  - placeholder
  - default value
- boolean and long-text variables should render with more appropriate controls
- system variables remain visibly distinct and mostly read-only

The result should feel more deliberate and usable while staying minimal.

## Architecture

- `App.tsx` remains the owner of tab state, save flow, run orchestration, and runtime history state
- `PrismEditor.tsx` remains responsible for editor-local presentation and workbench interaction
- a new pure helper layer should manage:
  - runtime history state transitions
  - prompt version snapshot generation
  - line-based version diff rows
- existing variable sync helpers should preserve richer variable metadata

## Data Flow

1. Starting a run creates a new run-history entry in the active tab state with `running` status.
2. Cancelling or completing a run updates that same entry and mirrors the latest result into the top-level run state.
3. Saving a prompt routes through `buildSavedPrompt`, which now generates version snapshots when content changes.
4. Opening a prompt tab loads both variable metadata and saved versions.
5. The versions workbench compares a selected saved version to the live editor content.

## Error Handling

- Abort-triggered cancellation should surface as `Cancelled`, not a failure toast
- if a provider does not support true server-side cancellation, Aura should still stop waiting locally
- malformed or missing version data should degrade to empty states rather than breaking the editor
- unsupported variable metadata should fall back to plain text inputs

## Testing

- Unit tests for runtime history state transitions
- Unit tests for version snapshot generation and diff output
- Regression tests ensuring save flow does not duplicate unchanged versions
- Full `npm run test:run`
- Full `npm run build`

## Acceptance Criteria

- Users can cancel an active IDE run and see the run marked as cancelled
- Output history is visible per tab and selecting past runs updates the detail view
- Saving prompts creates usable version snapshots without duplicating unchanged content
- Users can open a versions view and inspect a readable diff against current editor content
- Variable editing feels more structured and professional while keeping Aura visually minimal
