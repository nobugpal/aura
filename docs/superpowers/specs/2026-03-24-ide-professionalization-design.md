# Aura IDE Professionalization Round 1 Design

**Status:** Approved in chat and proceeding directly to implementation

**Goal**

Make Aura's IDE feel complete and professional without losing its elegant minimal sci-tech style.

**Scope**

- Add a real in-editor workbench for inspection, preview, and output
- Make `Run` show actual execution results inside the IDE
- Replace the fake editor simulator with a true resolved-prompt preview
- Tighten MuseAir keyboard flow and result handling

**Non-Goals**

- No heavy enterprise dashboard UI
- No per-prompt model binding
- No Jinja-style advanced variable engine in this round
- No broad refactor of unrelated product areas

**Design**

Aura keeps its current editor shell, typography, dark glass surfaces, and restrained neon accents. Instead of copying AI-Gist's heavier split-editor management surface, Aura adds a compact bottom workbench inside the editor with three tabs:

- `Inspector`: prompt sections, variable summary, lint summary
- `Preview`: resolved prompt text after variable substitution
- `Output`: latest model response, running state, and errors

This keeps the writing area visually dominant while finally completing the `write -> inspect -> preview -> run -> see result` workflow.

**Data Flow**

1. Editor content and variable defaults remain in the active tab state.
2. Preview is derived from `resolvePromptVariables(...)`.
3. Run stores ephemeral runtime state per tab:
   - resolved prompt
   - output text
   - running state
   - error state
4. PrismEditor renders that runtime state in the bottom workbench.
5. MuseAir uses the same variable resolution path and gains a live filled preview.

**Implementation Notes**

- Extract pure editor workbench helpers for sections, lint summary, and palette navigation
- Add tests before production code
- Preserve Aura's minimal appearance by favoring one compact workbench over multiple floating panels

**Testing**

- Unit tests for section parsing, line mapping, lint summary, and MuseAir index movement
- Full `npm run test:run`
- Full `npm run build`
