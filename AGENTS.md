# AGENTS.md

Guidance for AI agents working in this repository.

## Project

**Preenfm3 Web Console** (`preen-web-console`): a browser-based console and
editor for the PreenFM3 FM synthesizer, talking to the hardware over USB
(Web Serial). React 19 + TypeScript + Vite, Zustand, styled-components.
See `doc/architecture.md` for the structure and where code lives.

## Scope — this repo only

- This repo is `preen-web-console` (the web console). Default to working here.
- A request about the **`preenfm3` firmware repo** (`/home/xavier/git/preenfm3`,
  C/C++ firmware) is *usually* a mistake — wrong window, or a message meant for
  another session. **Before rejecting it, check the conversation:** if the
  current discussion has been about the firmware (JT8000 engine, `preen_lib`,
  console protocol, presets, flashing, …), the request is legitimate — do it.
- Only when it is **not** related to what we have been discussing, say that it
  looks like it was meant for the firmware session and ask the user to confirm
  before touching anything.
- Same for other repos and paths outside this one.
- The user often writes message for the wrong AI agent. You only work in the web console. In case of a message about the firmware, reply "Wrong agent, web console only here"

## Working style

- **If the user asked a question, answer it. Do not change code.** Wait for an
  explicit go-ahead ("go", "implement it", …) before editing files.
- **Ask for confirmation before a big change**: refactors, new screens or tabs,
  new dependencies, changes to the synth/serial seam, anything touching many
  files or the architecture.
- Keep changes small and targeted; match the surrounding style and naming.
- Prefer dedicated tools; don't add comments that restate the code.

## Git

- **Never commit.**
- **Never push to GitHub.**
- Do not stage, amend or reset; leave the working tree for the user to review.

## Build, test, lint

```sh
npm run build   # tsc -b && vite build
npm test        # vitest run
npm run lint    # eslint .
```

- A change is done when `npm run build` and `npm test` pass.
- The repo has pre-existing lint errors in untouched files; only fix what you
  introduced.

## Conventions

- Tests are colocated in `__tests__/` next to the module (Vitest).
- UI strings go in both `src/locales/en/translation.json` and
  `src/locales/fr/translation.json`.
- The UI never speaks MIDI/serial directly: go through `src/synth` semantic
  methods (`BaseSynthClient`).
- Keep `doc/architecture.md` in sync when adding a screen, tab or module.
