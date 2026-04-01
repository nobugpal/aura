# Aura IDE Round 1.5 Design

**Status:** Approved in chat for implementation

**Goal**

Make Aura's IDE feel more complete, more precise, and more Mac-like in usability without losing its elegant minimal sci-tech character.

**Product Direction**

This round should make the IDE feel quieter, sharper, and more confident:

- beautiful like a native desktop tool
- minimal in chrome, but high-signal in interaction
- fast to understand at first glance
- precise when the user needs deeper inspection

Aura must not become a heavy dashboard. The editor remains the hero surface.

**Scope**

- Add output actions for copying and clearing run results
- Upgrade lint navigation from line-level jumps to exact-range jumps with temporary visual highlight
- Make the bottom workbench resizable with drag interaction and persisted height
- Reduce first-load cost through route-level lazy loading and bundle chunking

**Non-Goals**

- No visual redesign of Aura's overall style system
- No new third-party UI framework
- No broad rewrite of editor architecture
- No per-prompt model binding in this round
- No enterprise-style side panels or dense inspector grids

**Interaction Design**

1. **Output Workbench Actions**

The `Output` tab should keep the same restrained visual system, but gain a compact action row:

- `Copy Output`
- `Copy Prompt`
- `Clear`

These actions should appear lightweight and contextual, not primary-button heavy. `Clear` only resets the active tab's runtime state and never touches editor content.

2. **Precise Lint Navigation**

Lint items already carry character ranges. Aura should use those ranges directly:

- clicking a lint item scrolls the editor to the exact issue position
- the editor selection moves to the issue range when possible
- the highlight layer shows a soft temporary flash over the matched range

The visual emphasis should be refined and short-lived, closer to a macOS find highlight than an error banner.

3. **Resizable Workbench**

The workbench should stop being a fixed-height footer and become an adjustable tool surface:

- a thin drag handle separates editor and workbench
- dragging changes height in real time
- height is clamped to safe min/max values
- the chosen height persists locally

Default height stays compact so the writing surface still dominates.

4. **Bundle Strategy**

Aura currently ships too much in the initial bundle. The first response should feel lighter:

- lazy-load major view surfaces such as Library, IDE adjunct areas, Reactor, and Settings
- separate heavy runtime libraries into manual chunks
- avoid over-fragmenting the app into too many tiny chunks

The user should feel faster startup without seeing loading complexity.

**Architecture**

- `App.tsx` remains the owner of active-tab run state
- `PrismEditor.tsx` owns editor-local interaction state such as workbench height and active lint focus
- a small pure helper layer should be added for:
  - range-to-line mapping
  - safe highlight normalization
  - workbench height clamping
  - output action availability
- a lightweight persistence helper can store workbench UI preferences in `localStorage`

**Data Flow**

1. `App.tsx` stores run output, resolved prompt, error state, and updated timestamp per tab.
2. `PrismEditor.tsx` renders those states and exposes output actions.
3. Clicking a lint issue converts the lint range into:
   - target line
   - target selection start/end
   - temporary highlighted range
4. Workbench height is restored on mount and updated while dragging.
5. Vite loads heavyweight surfaces on demand rather than forcing them into the first paint.

**Error Handling**

- Copy actions fail silently with a small toast-style fallback if clipboard access is unavailable.
- Clearing output is safe and idempotent.
- If a lint range is malformed, Aura falls back to line jump behavior rather than breaking navigation.
- If persisted workbench height is invalid, Aura falls back to default height.

**Testing**

- Unit tests for range normalization and workbench height clamping
- Unit tests for runtime output action helpers where useful
- Full `npm run test:run`
- Full `npm run build`
- Confirm chunk output improves or is at least split more intelligently than the current monolith

**Acceptance Criteria**

- Users can copy output and resolved prompt directly from the output workbench
- Users can clear runtime output for the active tab without affecting editor text
- Clicking a lint issue jumps to the exact location and visually highlights it
- Users can drag the workbench height and keep that preference across reloads
- The production build still passes and the startup bundle is split more intentionally
