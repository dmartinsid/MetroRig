# Deep Architecture Specification

**Approved**: 2026-12-12 - user: "aprovado"

## Problem Statement

After the layered refactor (AD-028) and the additions of Tuplets (AD-029) and mobile layouts (AD-030 to AD-032), seven architectural friction points accumulated across MetroRig's TypeScript and Rust stacks. Pattern invariants leak across five TypeScript modules, a 16-message cross-stack protocol causes a live `gridMirror` highlight desync during deferred Tuplet re-lays, `StateManager` and `Session` pass-throughs add shallow indirection, `Engine` choreographs eight ordering-sensitive calls across `Clock`/`Pattern`/`Trainer`, `Header`/`Stadium`/`Editor` duplicate live BPM and catalog key derivation, and `Pad`/`Drums`/`Click` expose wide internal state. Deepening all seven seams concentrates logic, fixes the live highlight desync, simplifies tests, and keeps every module AI-navigable.

## Goals

- [ ] Deepen the `domain` Pattern and Beat-cell module so `Session` and `Editor` perform zero raw cell-grid math or direct `gridData` mutation
- [ ] Replace the 16-message pattern handshake across `EnginePort`, AudioWorklet, and Rust FFI with one atomic pattern commit and an engine-owned 13-bit active-track tick bitmask
- [ ] Delete `StateManager` and dead `PracticeLog` TS code, isolate engine lifecycle inside `Transport`, and unify Improv behind `session.improv`
- [ ] Encapsulate `Clock`, `Pattern`, and `Trainer` inside a deep Rust `Sequencer` module and deepen `Pad`, `Drums`, and `Click` with zero warnings and bit-identical golden audio output
- [ ] Expose authoritative derived display state (`displayBpm`, catalog entries) on `Session` and update `Editor` mix/playback controls without rebuilding the grid DOM
- [ ] Record `AD-033` in `.specs/STATE.md` and keep `GLOSSARY.md`, `CONTRIBUTING.md`, `tests/layers.test.ts`, and `tests/docs.test.ts` green

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| New user-facing musical features or UI visual redesign | Refactor preserves all screens, sounds, and controls except fixing the `gridMirror` mid-beat desync |
| IndexedDB schema version migration or removal of the `practice_logs` store | Preserving store creation in `onupgradeneeded` avoids migration risk for existing browser databases |
| Keeping `tests/fixtures/tests_kept.py` pinned to `591f031` names/assertions | User approved replace-don't-layer (Q2); `tests_kept.py` remains a historical artifact of AD-028 |
| Changing audio synthesis math, levels, or golden audio outputs | Golden audio fingerprints in `engine/src/golden_tests.rs` stay bit-for-bit identical |
| CSS restructuring of `src/ui/index.css` | Not part of the seven deepening candidates |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Scope packaging (Q1) | Single phased feature `deep-architecture` | Candidates C1/C3/C5 and C2/C4 connect directly across seams | y |
| Test strategy (Q2, Q8, Q12) | Replace, don't layer; keep golden audio bit-identical; update `tests/wasm.test.ts` | Tests belong at deep interfaces, not deleted shallow modules or private fields | y |
| FFI contract cleanup (Q3, Q9) | Remove redundant setters, keep `engine_update_grid`, return 13-bit active-track mask on tick | WASM has no external consumers; eliminates `gridMirror` desync and ordering traps | y |
| `StateManager` and `PracticeLog` (Q4) | Delete `stateManager.ts` and TS `PracticeLog` interface; keep IndexedDB store creation | Zero production callers; keeping store creation avoids DB version bump | y |
| Improv seam (Q5) | `session.improv` owns reads and commands; delete 5 pass-throughs on `Session` | One coherent Improv seam shrinks `Session`'s interface | y |
| `Trainer` ownership in Rust (Q6) | `Sequencer` owns `Clock`, `Pattern`, and `Trainer`; update `tests/layers.test.ts` | `Engine` becomes purely instrument composition and mixing | y |
| Design It Twice scope (Q7) | Run parallel sub-agents on C1, C2, and C4; design C3, C5, C6, C7 directly | Highest architectural leverage sits on the Pattern, Engine, and Sequencer seams | y |
| Editor redraw scope (Q10) | Incremental DOM updates for `mix` and `playback`; full grid rebuild only on layout/step changes | Avoids destroying grid DOM and losing keyboard focus during Mute/Solo | y |
| `dsp/filter.rs` and `pad/tests.rs` (Q11) | Absorb `low_pass` into `pad/`, delete `dsp/filter.rs`, move Pad tests to `pad/tests.rs` | 4-line single-caller file fails the deletion test; 1,769 test lines obscure 280 prod lines | y |
| Governance and `main.ts` (Q13, Q14) | Record `AD-033`, sync `GLOSSARY.md` + `CONTRIBUTING.md`, extract `bootApp` in `src/main.ts` | Preserves durable architectural decisions and makes composition root explicit | y |
| Implicit dimension: Auth & rate limits | N/A because MetroRig is a local client-only web app with no authentication or remote APIs | Bounded to feature scope | y |
| Implicit dimension: Observability | N/A beyond existing console error logging on audio/asset load failure | No metrics or tracing infrastructure exists in the app | y |

**Open questions:** none - all resolved or logged above.

---

## User Stories

### P1: Deep Pattern and Beat-cell Domain Module (Candidate 1) ⭐ MVP

**User Story**: As a maintainer, I want all Cell, Beat-cell, meter-change, figure-stamping, and groove transformations inside one deep `domain` Pattern module so that invariants live in one place and test in-process without audio or storage fakes.

**Why P1**: `Session` and `domain/layout.ts` are the hottest recent code (`tuplets`); deepening them first removes ~120 lines of grid arithmetic from `Session` and unblocks clean `app` and `ui` seams.

**Acceptance Criteria**:

1. The `src/domain/` layer SHALL encapsulate meter resizing, single-cell toggling, rhythmic figure stamping, groove application, groove extraction, and straight-baseline bar queries behind one deep Pattern module while keeping `src/domain/layout.ts` present.
2. WHEN any Pattern mutation leaves every beat in every bar at 4 straight cells THEN the Pattern module SHALL omit or remove `beatCells` and keep all 13 track arrays aligned to `patternCells(preset)` length.
3. WHEN `Session` processes `setTimeSignature`, `editStep`, `applyGroove`, or `saveGroove` THEN `Session` SHALL delegate grid and layout mutation to the Pattern module and determine whether layout changed from the module's return value without calling `JSON.stringify` on `beatCells` or constructing synthetic layout objects.
4. WHILE rendering or interacting with the step grid the `Editor` screen SHALL read layout state without mutating `session.preset.gridData` or fabricating synthetic `{ beatCells: undefined }` objects.
5. The `src/domain/` layer SHALL remove dead pre-AD-029 exports (`barOfStep`, `stepInBar`, `barSteps`, `writeBar`, `applyFigure`, and the legacy numeric overload of `isSustainedStep`) and cover their rules through the deep Pattern module's tests.

**Independent Test**: Run `vitest run tests/layout.test.ts tests/pattern.test.ts tests/bars.test.ts tests/app/session.test.ts` and inspect `src/app/session.ts` and `src/ui/editor.ts` for zero `JSON.stringify(beatCells)` or direct `gridData` writes.

---

### P1: Atomic Cross-Stack Engine Seam and Tick Track Bitmask (Candidate 2) ⭐ MVP

**User Story**: As a musician and maintainer, I want pattern layout and grid updates committed atomically across `EnginePort`, AudioWorklet, and WASM FFI and active-track highlights driven by the engine's actual sounded step so that mid-beat Tuplet edits never desync visuals from audio.

**Why P1**: Fixes a live mid-beat visual desync bug (`gridMirror` vs `pending_steps`) and eliminates the 16-message ordering fragility behind three recent bug-fix commits.

**Acceptance Criteria**:

1. WHEN `Transport` syncs a pattern layout to the engine THEN `EnginePort`, `MetronomeNode`, `metronome-processor.ts`, and `engine/src/ffi.rs` SHALL transfer measure length, bar count, per-cell step units, and all 13 track grids in one atomic commit while keeping single-track grid updates for edits that do not change layout.
2. The compiled WASM module and `engine/src/ffi.rs` SHALL expose the atomic pattern commit export and omit the redundant split setters `engine_set_measure_length`, `engine_set_bars`, and `engine_set_step_units`, with `tests/wasm.test.ts` verifying the updated export list.
3. WHEN `Engine` triggers a step THEN `Engine` SHALL compute the 13-bit active-track bitmask directly from the step that sounded and return it alongside tick index and BPM across the FFI seam.
4. The AudioWorklet (`src/audio/metronome-processor.ts`) SHALL derive tick `activeTrackIds` exclusively from the engine-returned bitmask and contain no `gridMirror`, `TRACK_COUNT`, or `PATTERN_STEPS` duplicates.
5. WHILE playback is mid-beat and a Tuplet layout commit is deferred until the beat ends, WHEN a tick fires before the deferred layout takes effect THEN the worklet SHALL report the active tracks of the step that actually sounded rather than the pending layout's tracks.
6. WHILE playback is running, WHEN the caller commits an atomic pattern whose layout matches the active layout THEN `Sequencer` SHALL preserve the active playing beat and Tuplet layout without resetting playback position.

**Independent Test**: Rebuild WASM (`npm run build:wasm`) and run `npm run test:rust` plus `vitest run tests/wasm.test.ts tests/metronome-processor.test.ts tests/MetronomeNode.test.ts` including a dedicated deferred-Tuplet active-track mask test.

---

### P1: Collapse Shallow `StateManager` and Heal `Session` Seams (Candidate 3 + `main.ts`) ⭐ MVP

**User Story**: As a maintainer, I want `StateManager` and redundant pass-throughs deleted and `Transport`/`Improv` ownership cleanly separated so that `Session` is the sole owner of app state and engine lifecycle stays behind `Transport`.

**Why P1**: Removes a dead layer (`StateManager`), dead persistence methods (`PracticeLog`), and split `isAudioInit` engine access across `Session`.

**Acceptance Criteria**:

1. The `src/app/` layer SHALL delete `src/app/stateManager.ts`, remove `PracticeLog`, `logPracticeSession`, and `getPracticeLogs` from TypeScript code, and inject `Database` directly into `Session` while `src/storage/database.ts` continues creating the `practice_logs` store during `onupgradeneeded`.
2. The `Transport` module SHALL exclusively own engine initialization, retry-after-failure, playback commands (`start`, `stop`, `setBpm`, `restartPattern`), and `isAudioInit` checks so `Session` never reads `isAudioInit` or calls engine transport methods directly.
3. The `Improv` module exposed at `session.improv` SHALL own all Improv reads, chord/timbre/volume commands, and Pad gain conversion (`volume / 100`), and `Session` SHALL remove its five pass-through methods (`pressChord`, `stopChord`, `setTimbre`, `setPadVolume`, `loadSelectedTimbre`).
4. The composition root `src/main.ts` SHALL export an explicit `bootApp` function wiring `MetronomeNode`, `openDatabase`, `browserPreferences`, `Session`, `keepAwake`, and the five UI mounts while remaining at or below 150 lines.

**Independent Test**: Run `vitest run tests/app/session.test.ts tests/state.test.ts tests/keepAwake.test.ts tests/app.test.ts tests/layers.test.ts` with `src/app/stateManager.ts` absent.

---

### P1: Deep Rust `Sequencer` Module (Candidate 4) ⭐ MVP

**User Story**: As an engine maintainer, I want a deep `Sequencer` module in `engine/src/sequencer/` owning `Clock`, `Pattern`, and `Trainer` so that `Engine` only composes the sequencer with instruments and mixes audio blocks.

**Why P1**: Concentrates all pulse, bar-boundary, Tuplet re-lay, and Trainer ramp ordering invariants inside `engine/src/sequencer/` and eliminates dead fields on `Engine`.

**Acceptance Criteria**:

1. The `engine/src/sequencer/` layer SHALL export a `Sequencer` module owning `Clock`, `Pattern`, and `Trainer` (keeping `Trainer` decoupled from `Clock` and `Engine`) so `Engine` holds no `clock`, `pattern`, `trainer`, or `current_sample_index` fields and performs zero direct step-unit/first-hit/bar-start coordination.
2. The `Pattern` module SHALL store deferred Tuplet re-lay state in a single cohesive `Option<PendingLayout>` value rather than parallel `pending_*` fields.
3. The layer guard `tests/layers.test.ts` SHALL verify that `Sequencer` holds `trainer: Trainer` in one field, `Engine` holds zero timing or trainer fields, `Trainer` references neither `Engine` nor `Clock`, every Rust production file stays at or below 400 lines, and downward layer rules hold across both stacks.

**Independent Test**: Run `npm run test:rust` and `vitest run tests/layers.test.ts`, verifying direct `sequencer` timing tests pass without constructing `Click`, `Drums`, or `Pad`.

---

### P1: Deep `Session` Screen Read Interface and Incremental Editor Updates (Candidate 5) ⭐ MVP

**User Story**: As a musician and maintainer, I want `Session` to own live BPM display precedence and catalog item keys and `Editor` to update Mute/Solo and playback state in place so that Screens never drift on displayed tempo or destroy grid focus on mix toggles.

**Why P1**: Directly closes the recurring live-BPM drift bug class (L-004, L-060) across `Header` and `Stadium`.

**Acceptance Criteria**:

1. The `Session` interface SHALL expose an authoritative `displayBpm` getter (returning live tick BPM while playing, Trainer start BPM when playback starts before the first tick, and preset BPM when stopped or after preset load) so `header.ts` and `stadium.ts` read `session.displayBpm` without duplicating tempo precedence.
2. WHEN playback stops or a preset/song loads THEN `Session` SHALL clear cached live tick readings so `session.displayBpm` immediately reflects the preset BPM.
3. The `Session` interface SHALL expose unified catalog entries with pre-encoded source keys so `header.ts`, `stadium.ts`, and `editor.ts` never construct or parse `factory:`, `song:`, or `user:` prefixes directly.
4. WHILE the user types invalid or incomplete Speed Trainer inputs in `Editor` THEN `Stadium` SHALL still display the raw typed Trainer status text (preserving L-045), and `Editor` SHALL derive its Trainer indicator solely from `Session` state.
5. WHEN `Session` emits `mix` or `playback` without a grid or layout change THEN `Editor` SHALL update Mute/Solo button states, dimmed row classes, and playback UI on existing DOM elements without clearing and recreating the step grid container.

**Independent Test**: Run `vitest run tests/app/session.test.ts tests/app.test.ts` and `npm run test:mobile`, including a test asserting DOM cell node identity survives Mute/Solo toggles in `Editor`.

---

### P2: Deep `Pad` `Slot` and `Voice` Modules (Candidate 6)

**User Story**: As an audio maintainer, I want `Pad`'s `Slot` and `Voice` modules to own their fields and DSP behaviour privately and Pad's 1,769 test lines separated into `pad/tests.rs` so that `instruments/pad/` is deep and AI-navigable.

**Why P2**: High locality and navigability gain in Rust DSP without changing external contracts; cleanly sequenced after P1 seams.

**Acceptance Criteria**:

1. The `Slot` and `Voice` structs in `engine/src/instruments/pad/` SHALL keep all fields private and own slot lifecycle (`start`, `resume`, `fade_out`, `evict`, `retarget`, frame rendering) and voice synthesis/sample-crossing internally.
2. The `engine/src/instruments/pad/mod.rs` production file SHALL move its test suite to `engine/src/instruments/pad/tests.rs`.
3. The single-caller `engine/src/dsp/filter.rs` file SHALL be absorbed into `engine/src/instruments/pad/` and deleted, while Pad preserves AD-017 (zero audio-thread heap allocations) and all Pad tests pass.

**Independent Test**: Run `cargo test --manifest-path engine/Cargo.toml pad` and `vitest run tests/layers.test.ts`.

---

### P2: Deep `Drums` and `Click` Instrument Modules & Zero-Warning Engine (Candidate 7)

**User Story**: As an audio maintainer, I want `Drums` to store cohesive per-track state and own hi-hat choking, `Click` to use an explicit mode enum, and the Rust crate to compile cleanly without crate-wide `#![allow(dead_code)]` while keeping audio output bit-identical.

**Why P2**: Eliminates impossible split-array voice states, removes kit-specific constants from `Engine`, and exposes any future dead code at compile time.

**Acceptance Criteria**:

1. The `Drums` module (`engine/src/instruments/drums.rs`) SHALL replace its nine parallel arrays with a per-track state struct (`Option<ActiveVoice>`, `Option<FadingVoice>`, sample, takes bank, volume) and internalize the closed-hat-to-open-hat choke inside `Drums::trigger` so `Engine` does not import `HI_HAT_TRACK` or `OPEN_HAT_TRACK` or call `drums.choke`.
2. The `Click` module (`engine/src/instruments/click.rs`) SHALL model synth and sample playback modes with an explicit Rust enum rather than loose parallel fields beside a numeric mode.
3. The engine crate (`engine/src/lib.rs`) SHALL remove crate-wide `#![allow(dead_code)]`, compile with zero warnings under `cargo check` and `cargo test`, keep internal fields of `Sequencer`, `Drums`, and `Click` private in production, and pass all six bit-identical golden audio fingerprint tests in `engine/src/golden_tests.rs`.

**Independent Test**: Run `cargo check --manifest-path engine/Cargo.toml --all-targets`, `npm run test:rust`, and `npm run build:wasm`.

---

### P2: Governance and Documentation Sync

**User Story**: As a future contributor or AI agent, I want `AD-033`, `GLOSSARY.md`, and `CONTRIBUTING.md` updated to match the deepened architecture so that documentation and tests stay authoritative.

**Why P2**: Prevents future architecture reviews or contributors from re-litigating settled decisions or hitting stale file paths.

**Acceptance Criteria**:

1. The project decision log `.specs/STATE.md` SHALL record `AD-033` capturing the atomic FFI pattern seam, engine-owned tick bitmask, `Sequencer` ownership of `Clock`/`Pattern`/`Trainer`, `StateManager` removal, and deep Pattern domain module.
2. The `GLOSSARY.md` and `CONTRIBUTING.md` documents SHALL accurately describe the updated modules and paths with `tests/docs.test.ts` passing.

**Independent Test**: Run `vitest run tests/docs.test.ts`.

---

## Edge Cases

- IF an atomic pattern commit arrives with invalid step units (sum does not fit the bars, or exceeds 192 cells / 48 cells per bar) THEN `Sequencer` SHALL refuse the layout change without corrupting active playback or panicking.
- IF `AudioContext` or worklet initialization fails on first Play or chord press THEN `Transport` SHALL clear its pending init promise so the next user gesture retries cleanly.
- IF `localStorage` contains an unknown stored view mode THEN `Session` SHALL default to `'stadium'` (preserving AD-030).
- IF a legacy IndexedDB preset lacks `beatCells`, `bars`, `timeSignature`, or newly added drum tracks THEN `normalizePreset` and the Pattern module SHALL hydrate all 13 tracks to exact `patternCells` length without mutating factory presets.
- WHEN `setTimeSignature` receives the current signature unchanged THEN `Session` SHALL return `'unchanged'` without prompting `dialogs.confirm` or resetting playback (preserving L-019).
- WHEN `setTimeSignature` would exceed 32 sixteenths per bar THEN `Session` SHALL return `'too-long'` without mutating the preset or prompting confirmation.
- IF a late tick arrives from `VisualScheduler` whose step index falls outside the current pattern's cell count THEN `Session` SHALL ignore it safely (preserving L-021).

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| DEEP-01 | P1: Deep Pattern and Beat-cell Domain Module | Execute | Complete |
| DEEP-02 | P1: Deep Pattern and Beat-cell Domain Module | Execute | Complete |
| DEEP-03 | P1: Deep Pattern and Beat-cell Domain Module | Execute | Complete |
| DEEP-04 | P1: Deep Pattern and Beat-cell Domain Module | Execute | Complete |
| DEEP-05 | P1: Atomic Cross-Stack Engine Seam and Tick Track Bitmask | Execute | Complete |
| DEEP-06 | P1: Atomic Cross-Stack Engine Seam and Tick Track Bitmask | Execute | Complete |
| DEEP-07 | P1: Atomic Cross-Stack Engine Seam and Tick Track Bitmask | Execute | Complete |
| DEEP-08 | P1: Atomic Cross-Stack Engine Seam and Tick Track Bitmask | Execute | Complete |
| DEEP-09 | P1: Atomic Cross-Stack Engine Seam and Tick Track Bitmask | Execute | Complete |
| DEEP-10 | P1: Collapse Shallow StateManager and Heal Session Seams | Execute | Complete |
| DEEP-11 | P1: Collapse Shallow StateManager and Heal Session Seams | Execute | Complete |
| DEEP-12 | P1: Collapse Shallow StateManager and Heal Session Seams | Execute | Complete |
| DEEP-13 | P1: Collapse Shallow StateManager and Heal Session Seams | Execute | Complete |
| DEEP-14 | P1: Deep Rust Sequencer Module | Execute | Complete |
| DEEP-15 | P1: Deep Rust Sequencer Module | Execute | Complete |
| DEEP-16 | P1: Deep Rust Sequencer Module | Execute | Complete |
| DEEP-17 | P1: Deep Session Screen Read Interface and Incremental Editor Updates | Execute | Complete |
| DEEP-18 | P1: Deep Session Screen Read Interface and Incremental Editor Updates | Execute | Complete |
| DEEP-19 | P1: Deep Session Screen Read Interface and Incremental Editor Updates | Execute | Complete |
| DEEP-20 | P2: Deep Pad Slot and Voice Modules | Execute | Complete |
| DEEP-21 | P2: Deep Pad Slot and Voice Modules | Execute | Complete |
| DEEP-22 | P2: Deep Drums and Click Instrument Modules & Zero-Warning Engine | Execute | Complete |
| DEEP-23 | P2: Deep Drums and Click Instrument Modules & Zero-Warning Engine | Execute | Complete |
| DEEP-24 | P2: Governance and Documentation Sync | Execute | Complete |

**Coverage:** 24 total, 24 mapped to tasks, 0 unmapped

---

## Sources

- `.specs/features/deep-architecture/context.md` - Grilling Rounds 1 and 2 (Q1–Q14), all confirmed by user (`"recomendacoes"`)
- `/tmp/architecture-review-20261212-181615.html` - 2026-12-12 architecture deepening review (Candidates 1–7)
- `.specs/STATE.md` - Active project architectural decisions (AD-001 through AD-032)
- `GLOSSARY.md` & `CONTRIBUTING.md` - Project domain vocabulary and layer rules

---

## Success Criteria

- [ ] `npm run test:rust` passes with zero compiler warnings and all 6 golden audio fingerprints unchanged
- [ ] `npm run test:js` passes (including `tests/layers.test.ts`, `tests/docs.test.ts`, `tests/wasm.test.ts`, and migrated unit/integration tests)
- [ ] `npm run test:mobile` passes across desktop and phone viewports
- [ ] `npm run build` succeeds cleanly (WASM release build + Vite production bundle)
- [ ] All 24 requirements (`DEEP-01` through `DEEP-24`) pass independent Verifier checks with zero open findings
