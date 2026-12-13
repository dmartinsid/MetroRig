# Deep Architecture Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/deep-architecture/design.md`
**Status**: In Progress
**Approved**: 2026-12-12 - user: "aprovo e vamos de subagents"
**Build**: `npm run build`
**Run rust**: `cargo test --manifest-path engine/Cargo.toml`
**Run js**: `npx vitest run --reporter=verbose`
**Run mobile**: `npx vitest run --config vitest.mobile.config.ts --reporter=verbose`

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `CONTRIBUTING.md`, `package.json`, `vitest.config.ts`, `vitest.mobile.config.ts`, `.github/workflows/deploy.yml`; no coverage thresholds, so strong defaults apply with replace-don't-layer policy (Q2).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| TS Domain (`pattern`, `layout`, `meter`, `preset`) | unit | All branches, 1:1 to DEEP-01..04, all edge cases & immutability | `tests/layout.test.ts`, `tests/pattern.test.ts`, `tests/bars.test.ts`, `tests/meter.test.ts`, `tests/preset.test.ts` | `npx vitest run --reporter=verbose` |
| TS Storage & App (`database`, `session`, `transport`, `improv`, `library`) | unit | 1:1 to DEEP-10..12, DEEP-17..18 with fakes, no DOM | `tests/app/session.test.ts`, `tests/state.test.ts`, `tests/keepAwake.test.ts` | `npx vitest run --reporter=verbose` |
| TS Audio Seam (`MetronomeNode`, `metronome-processor`) | unit | 1:1 to DEEP-05..09: atomic commit, bitmask decoding, zero gridMirror | `tests/MetronomeNode.test.ts`, `tests/metronome-processor.test.ts` | `npx vitest run --reporter=verbose` |
| TS UI Screens & Composition Root (`header`, `stadium`, `editor`, `improv`, `main`) | integration | 1:1 to DEEP-03, DEEP-13, DEEP-17..19 against real `index.html` + phone viewports | `tests/app.test.ts`, `tests/mobile/phone.test.ts` | `npx vitest run --reporter=verbose` / `npm run test:mobile` |
| Shipped WASM | integration | Export contract, atomic commit, tick bitmask, pad & kit smoke tests | `tests/wasm.test.ts` | `npx vitest run --reporter=verbose` |
| Rust Sequencer (`sequencer/`) | unit | 1:1 to DEEP-05..09, DEEP-14..15 without audio buffers or instruments | `engine/src/sequencer/tests.rs`, `engine/src/sequencer/*.rs` | `cargo test --manifest-path engine/Cargo.toml` |
| Rust Instruments & Engine (`pad`, `drums`, `click`, `engine`, `ffi`) | unit | 1:1 to DEEP-20..23, AD-017 zero-alloc, all 6 golden fingerprints bit-identical | `engine/src/instruments/pad/tests.rs`, `engine/src/ffi_tests.rs`, `engine/src/golden_tests.rs`, `engine/src/engine.rs` | `cargo test --manifest-path engine/Cargo.toml` |
| Layer Rules & Docs | unit | 1:1 to DEEP-16, DEEP-24: downward rules, 400-line Rust cap, `AD-033`, doc paths | `tests/layers.test.ts`, `tests/docs.test.ts` | `npx vitest run --reporter=verbose` |

## Gate Check Commands

> Generated from codebase - confirm before Execute. `tsc --noEmit` fails on pre-existing AudioWorklet globals and `?url` imports and the project has no linter; Rust zero-warning enforcement uses `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets`.

| Gate Level | When to Use | Command |
| ---------- | ----------- | ------- |
| Quick | After a Rust-only or TS-domain-only task | `cargo test --manifest-path engine/Cargo.toml` (Rust) or `npx vitest run` (TS) |
| Full | After an app, audio, UI, or cross-stack task | `cargo test --manifest-path engine/Cargo.toml && npx vitest run` |
| Build | After Phase 4 (WASM rebuild), Phase 5 (zero-warning Rust + WASM), and Phase 6 (final) | `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets && npm run build && npm run test:rust && npm run test:js && npm run test:mobile` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Deep Pattern & Beat-cell Domain Module (C1)

```
T1 → T2 → T3 → T4
```

### Phase 2: Collapse StateManager & Heal Session Seams (C3 + main.ts)

```
T4 → T5 → T6 → T7 → T8
```

### Phase 3: Deep Session Screen Read Interface & Incremental Editor (C5)

```
T8 → T9 → T10 → T11
```

### Phase 4: Deep Rust Sequencer & Atomic Cross-Stack Seam (C4 + C2)

```
T11 → T12 → T13 → T14 → T15
```

### Phase 5: Deep Rust Instruments & Zero-Warning Engine (C6 + C7)

```
T15 → T16 → T17 → T18
```

### Phase 6: Governance & Documentation Sync

```
T18 → T19
```

---

## Task Breakdown

### T1: Tighten meter and beat-cell geometry kernel

**Status**: ✅ Complete
**What**: Remove the legacy numeric overload of `isSustainedStep` in `src/domain/meter.ts` (keeping only `beatCells: readonly number[]`) and extend `src/domain/layout.ts` with `span` on `locateCell`, straight-baseline beat-cell lookup, and immutable beat-re-lay helpers; update `tests/meter.test.ts` and `tests/layout.test.ts`.
**Where**: `src/domain/layout.ts`
**Depends on**: None
**Reuses**: Existing `barBeatCells`, `cellSpan`, `nearestCell`, and `STRAIGHT_UNITS` in `src/domain/layout.ts`
**Requirement**: DEEP-01, DEEP-04

**Done when**:

- [x] `src/domain/layout.ts` stays present and exports `locateCell` with `span: readonly [number, number]` and straight-baseline query
- [x] `isSustainedStep` in `src/domain/meter.ts` accepts only `beatCells: readonly number[]` (legacy numeric overload removed)
- [x] All callers of `isSustainedStep` pass `beatCells` arrays
- [x] Gate check passes: `npx vitest run`
- [x] Test count: all existing JS test suites pass with migrated `meter` and `layout` tests

**Tests**: unit
**Gate**: quick

**Commit**: `refactor(domain): tighten meter sustain signature and beat-cell layout kernel`

---

### T2: Build deep immutable Pattern module and remove pre-AD-029 helpers

**Status**: ✅ Complete
**What**: Implement pure immutable `normalizePattern`, `editCell`, `changeTimeSignature`, `applyGroove`, `extractGroove`, and `readBar` in `src/domain/pattern.ts` enforcing 13-track alignment and single straight-`beatCells` cleanup; delete dead pre-AD-029 exports (`barOfStep`, `stepInBar`, `barSteps`, `writeBar`, `applyFigure`, `fitBar`, `patternLength`); delegate `src/domain/preset.ts` layout/bar/kit repair to `normalizePattern`; migrate `tests/pattern.test.ts`, `tests/bars.test.ts`, and `tests/preset.test.ts`.
**Where**: `src/domain/pattern.ts`
**Depends on**: T1
**Reuses**: `src/domain/layout.ts`, `src/domain/kit.ts`, `src/domain/meter.ts`
**Requirement**: DEEP-01, DEEP-02, DEEP-04

**Done when**:

- [x] `normalizePattern`, `editCell`, `changeTimeSignature`, `applyGroove`, `extractGroove`, and `readBar` never mutate input objects/arrays
- [x] Every returned pattern holds all 13 `TRACKS` aligned to `patternCells` and omits `beatCells` whenever every beat is straight
- [x] `barOfStep`, `stepInBar`, `barSteps`, `writeBar`, `applyFigure`, `fitBar`, and `patternLength` are removed
- [x] `src/domain/preset.ts` delegates layout/bar/kit validation to `normalizePattern` without duplicating `beatCells` cleanup
- [x] Gate check passes: `npx vitest run`
- [x] Test count: `tests/pattern.test.ts`, `tests/bars.test.ts`, and `tests/preset.test.ts` cover every transformation, edge case, and immutability invariant

**Tests**: unit
**Gate**: quick

**Commit**: `refactor(domain): deepen immutable Pattern module and drop dead pre-AD-029 helpers`

---

### T3: Delegate Session pattern mutations to the deep Pattern module

**Status**: ✅ Complete
**What**: Replace raw grid, meter, figure, and groove manipulation in `src/app/session.ts` (`setTimeSignature`, `editStep`, `applyGroove`, `saveGroove`, `savePreset`) with calls to `changeTimeSignature`, `editCell`, `applyGroove`, `extractGroove`, and `normalizePattern`, eliminating `JSON.stringify(beatCells)` and synthetic groove layout objects; update `tests/app/session.test.ts`.
**Where**: `src/app/session.ts`
**Depends on**: T2
**Reuses**: `src/domain/pattern.ts`
**Requirement**: DEEP-02, DEEP-03

**Done when**:

- [x] `src/app/session.ts` contains zero `JSON.stringify` calls on `beatCells` and zero synthetic groove layout objects
- [x] `setTimeSignature` returns `'unchanged'` / `'too-long'` / `'declined'` / `'changed'` using speculative `changeTimeSignature` before `dialogs.confirm`
- [x] `editStep` routes `syncLayout` vs `sendTrack` strictly from `editCell(...).layoutChanged`
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: all `tests/app/session.test.ts` and `tests/app.test.ts` cases pass

**Tests**: unit
**Gate**: full

**Commit**: `refactor(app): delegate Session pattern edits and meter changes to domain Pattern`

---

### T4: Switch Editor and Stadium screens to read-only Pattern queries

**Status**: ✅ Complete
**What**: Update `src/ui/editor.ts` and `src/ui/stadium.ts` to read `readBar` and `locateCell` from `src/domain/pattern.ts`, eliminating direct `session.preset.gridData[trackId] ??=` mutation and synthetic `{ ...session.preset, beatCells: undefined }` objects; add a test in `tests/app.test.ts` verifying Editor never mutates `gridData` during render.
**Where**: `src/ui/editor.ts`
**Depends on**: T3
**Reuses**: `readBar` and `locateCell` from `src/domain/pattern.ts`
**Requirement**: DEEP-03

**Done when**:

- [x] `src/ui/editor.ts` contains zero `gridData[` mutations and zero `beatCells: undefined` literals
- [x] `src/ui/stadium.ts` reads `readBar` and `locateCell` (including `span`) cleanly
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: `tests/app.test.ts` passes including read-only render verification

**Tests**: integration
**Gate**: full

**Commit**: `refactor(ui): switch Editor and Stadium to read-only Pattern bar queries`

---

### T5: Delete StateManager and dead PracticeLog TS interface

**Status**: ✅ Complete
**What**: Remove `PracticeLog` from `src/domain/preset.ts` and `logPracticeSession`/`getPracticeLogs` from `src/storage/database.ts` (preserving `practice_logs` store creation in `onupgradeneeded`), delete `src/app/stateManager.ts`, and inject `Database` directly into `Session` (owning `preset`, `view` defaulting to `'stadium'`, `isPlaying`, and `prefs`); migrate `tests/state.test.ts`, `tests/app/session.test.ts`, `tests/keepAwake.test.ts`, `tests/app.test.ts`, and `src/main.ts`.
**Where**: `src/storage/database.ts`
**Depends on**: T4
**Reuses**: `src/storage/database.ts` and `src/storage/preferences.ts`
**Requirement**: DEEP-10

**Done when**:

- [x] `src/app/stateManager.ts` does not exist
- [x] `PracticeLog`, `logPracticeSession`, and `getPracticeLogs` are absent from `src/` while `database.ts` still creates `practice_logs` on IndexedDB upgrade
- [x] `Session` receives `database: Database` directly and defaults unknown stored `viewMode` to `'stadium'`
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: migrated `tests/state.test.ts`, `tests/app/session.test.ts`, `tests/keepAwake.test.ts`, and `tests/app.test.ts` pass

**Tests**: unit
**Gate**: full

**Commit**: `refactor(app): delete shallow StateManager and dead PracticeLog methods`

---

### T6: Give Transport exclusive ownership of engine lifecycle and init guards

**Status**: ✅ Complete
**What**: Move all engine transport commands (`start`, `stop`, `setBpm`, `restartPattern`, `sampleRate`, `visualDelayMs`, tick subscription) and `isAudioInit` guards behind `src/app/transport.ts` so `Session` never checks `transport.isAudioInit` or invokes transport methods on `EnginePort` directly; update `tests/app/session.test.ts`.
**Where**: `src/app/transport.ts`
**Depends on**: T5
**Reuses**: Existing `Transport` retry and sync logic in `src/app/transport.ts`
**Requirement**: DEEP-11

**Done when**:

- [x] `src/app/session.ts` never references `isAudioInit` and delegates all transport/playback calls to `Transport`
- [x] `Transport.startEngine` still clears its failed promise so the next gesture retries cleanly
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: `tests/app/session.test.ts` verifies engine init retry and guarded transport calls

**Tests**: unit
**Gate**: full

**Commit**: `refactor(app): isolate engine lifecycle and init guards inside Transport`

---

### T7: Unify Improv behind session.improv and remove Session pass-throughs

**Status**: ✅ Complete
**What**: Move Pad volume scaling (`volume / 100`) directly into `src/app/improv.ts`, remove `Transport.sendPadVolume` and the five Improv pass-through methods on `Session` (`pressChord`, `stopChord`, `setTimbre`, `setPadVolume`, `loadSelectedTimbre`), and update `src/ui/improv.ts` and `tests/app/session.test.ts` to call `session.improv.*`.
**Where**: `src/app/improv.ts`
**Depends on**: T6
**Reuses**: `Improv` in `src/app/improv.ts`
**Requirement**: DEEP-12

**Done when**:

- [x] `Session` no longer defines `pressChord`, `stopChord`, `setTimbre`, `setPadVolume`, or `loadSelectedTimbre`
- [x] `Improv` owns `engine.padVolume(this.padVolume / 100)` directly without bouncing through `Transport`
- [x] `src/ui/improv.ts` calls `session.improv.*` directly for all reads and commands
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: `tests/app/session.test.ts` and `tests/app.test.ts` pass including Pad volume scaling bounds (0, 70, 100)

**Tests**: unit
**Gate**: full

**Commit**: `refactor(app): unify Improv seam at session.improv and drop Session pass-throughs`

---

### T8: Export explicit bootApp composition root in src/main.ts

**Status**: ✅ Complete
**What**: Refactor `src/main.ts` to export an explicit `bootApp(deps?)` composition function wiring `MetronomeNode`, `openDatabase()`, `browserPreferences`, `Session`, `keepAwake`, and the five UI screen mounts while preserving auto-boot in the browser and staying ≤150 lines; verify with `tests/app.test.ts` and `tests/layers.test.ts`.
**Where**: `src/main.ts`
**Depends on**: T7
**Reuses**: Existing `src/main.ts` wiring
**Requirement**: DEEP-13

**Done when**:

- [x] `src/main.ts` exports `bootApp` and remains ≤150 lines
- [x] `tests/layers.test.ts` and `tests/app.test.ts` pass with `bootApp` exercised
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: all JS suites pass

**Tests**: integration
**Gate**: full

**Commit**: `refactor(main): export explicit bootApp composition root`

---

### T9: Add authoritative displayBpm and typed catalog interface to Session

**Status**: ✅ Complete
**What**: Expose `displayBpm` getter on `Session` (returning live tick BPM while playing, `startBpmFor(preset)` before the first tick, and `preset.bpm` when stopped or after preset/song load with `lastTick` cleared per L-060) and unified `catalog` entries with pre-encoded source keys from `src/app/library.ts` + `src/app/session.ts`; add unit tests in `tests/app/session.test.ts`.
**Where**: `src/app/session.ts`
**Depends on**: T8
**Reuses**: `src/app/library.ts`, `src/domain/preset.ts` (`startBpmFor`)
**Requirement**: DEEP-17

**Done when**:

- [x] `session.displayBpm` returns preset BPM when stopped, `startBpmFor(preset)` on start before tick, live tick BPM on tick, and resets to preset BPM on Stop or preset/song load
- [x] `session.catalog` provides pre-encoded `{ value, label }` groups for signatures, genres, songs, trainers, factory grooves, and async user presets/grooves
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: `tests/app/session.test.ts` covers every `displayBpm` transition and catalog entry

**Tests**: unit
**Gate**: full

**Commit**: `refactor(app): expose authoritative displayBpm and typed catalog on Session`

---

### T10: Switch Header and Stadium to Session displayBpm and catalog

**Status**: ✅ Complete
**What**: Update `src/ui/header.ts` and `src/ui/stadium.ts` to read `session.displayBpm` and `session.catalog`, removing duplicated tempo-precedence logic and `factory:`/`song:`/`user:` key construction while preserving raw typed `trainerFields` rendering in `Stadium` (L-045); verify with `tests/app.test.ts`.
**Where**: `src/ui/header.ts`
**Depends on**: T9
**Reuses**: `session.displayBpm`, `session.catalog`, `session.trainerFields`
**Requirement**: DEEP-17, DEEP-18

**Done when**:

- [x] Neither `src/ui/header.ts` nor `src/ui/stadium.ts` imports `startBpmFor` or `SONGS` or builds `factory:`/`song:`/`user:` strings
- [x] `Header` and `Stadium` render tempo from `session.displayBpm` across playback, tick, preset, and tempo events
- [x] `Stadium` still shows raw typed Trainer text even while invalid (L-045)
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: all `tests/app.test.ts` header and stadium assertions pass

**Tests**: integration
**Gate**: full

**Commit**: `refactor(ui): drive Header and Stadium from Session displayBpm and catalog`

---

### T11: Make Editor mix/playback updates incremental and drive trainerDot from Session

**Status**: ✅ Complete
**What**: Update `src/ui/editor.ts` to populate grooves from `session.catalog`, drive `trainerDot` exclusively from `Session` `'trainer'`/`'preset'` events (removing the separate checkbox listener), and update Mute/Solo (`mix`) and playback (`playback`) DOM state in place without calling `drawGrid()`; add a DOM-identity test in `tests/app.test.ts`.
**Where**: `src/ui/editor.ts`
**Depends on**: T10
**Reuses**: `session.catalog`, `session.mix`, `isAudible`
**Requirement**: DEEP-17, DEEP-18, DEEP-19

**Done when**:

- [x] `src/ui/editor.ts` builds zero `factory:`/`user:` prefix strings and updates `trainerDot` only in `Session` subscription handlers
- [x] Toggling Mute/Solo (`mix`) or Play/Stop (`playback`) updates `.silenced`, `aria-pressed`, `sequencerDot`, and position without replacing `.step-cell` DOM nodes
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run`
- [x] Test count: `tests/app.test.ts` passes including step-cell DOM node identity check across Mute/Solo and Play/Stop

**Tests**: integration
**Gate**: full

**Commit**: `refactor(ui): update Editor mix and playback state in place without grid rebuild`

---

### T12: Collapse Pattern pending fields into Option<PendingLayout> and add atomic commit

**Status**: ✅ Complete
**What**: Replace the five parallel `pending*` fields in `engine/src/sequencer/pattern.rs` with a single inline `Option<PendingLayout>` struct and implement atomic `commit_pattern` (full validation before mutation, idempotent same-layout preservation, and deferred mid-beat Tuplet staging with all 13 track grids); keep file ≤400 production lines and add unit tests.
**Where**: `engine/src/sequencer/pattern.rs`
**Depends on**: T11
**Reuses**: Existing Tuplet bar-fill validation and beat-boundary math in `engine/src/sequencer/pattern.rs`
**Requirement**: DEEP-05, DEEP-09, DEEP-15

**Done when**:

- [x] `Pattern` holds `pending: Option<PendingLayout>` and zero parallel `pending_*` fields
- [x] `commit_pattern` validates meter, bars, step units, and grid lengths before mutating any state, is idempotent on unchanged layouts, and stages deferred mid-beat Tuplet commits atomically
- [x] `engine/src/sequencer/pattern.rs` stays ≤400 production lines
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml`
- [x] Test count: all Rust tests pass including atomic commit, rollback, idempotency, and pending-layout tests

**Tests**: unit
**Gate**: quick

**Commit**: `refactor(engine): collapse Pattern pending state and add atomic commit_pattern`

---

### T13: Build deep Rust Sequencer module and slim Engine to 4 fields

**Status**: ✅ Complete
**What**: Implement `Sequencer` in `engine/src/sequencer/mod.rs` owning `Clock`, `Pattern`, pure `Trainer`, `playing`, and `last_tick: Option<Tick>` (with 13-bit `active_mask`), keeping `Clock`/`Pattern`/`Trainer` private behind the seam and preserving exact float evaluation order; add direct timing/Tuplet/Trainer/bitmask tests in `engine/src/sequencer/tests.rs`; shrink `Engine` in `engine/src/engine.rs` to 4 fields (`sequencer`, `click`, `drums`, `pad`) and delete dead `current_sample_index`.
**Where**: `engine/src/sequencer/mod.rs`
**Depends on**: T12
**Reuses**: `engine/src/sequencer/{clock,pattern,trainer}.rs`
**Requirement**: DEEP-07, DEEP-08, DEEP-14, DEEP-15

**Done when**:

- [x] `Engine` holds only `sequencer`, `click`, `drums`, and `pad` (zero `clock`, `pattern`, `trainer`, `current_sample_index`, or `last_tick_*` fields)
- [x] `Trainer` remains decoupled from `Clock` and `Engine` inside `engine/src/sequencer/trainer.rs`
- [x] `engine/src/sequencer/tests.rs` proves Tuplet onsets, deferred re-lay active-track masks, idempotent commits, and Trainer ramps without constructing `Engine` or audio buffers
- [x] All 6 golden audio fingerprints in `engine/src/golden_tests.rs` pass bit-identically
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml`
- [x] Test count: all Rust tests pass with new `sequencer::tests`

**Tests**: unit
**Gate**: quick

**Commit**: `refactor(engine): introduce deep Sequencer module and slim Engine to four fields`

---

### T14: Switch Rust FFI to atomic engine_commit_pattern and bit-packed engine_get_tick

**Status**: ✅ Complete
**What**: Replace `engine_set_measure_length`, `engine_set_bars`, and `engine_set_step_units` in `engine/src/ffi.rs` with `engine_commit_pattern`, pack `((active_mask as i32) << 8) | (index & 0xFF)` in `engine_get_tick`, remove the obsolete granular setters from `Engine` and `Sequencer`, update `engine/src/golden_tests.rs` (keeping all 6 expected FNV-1a hashes unchanged) and `engine/src/ffi_tests.rs`, and update `tests/layers.test.ts` so the Trainer field check inspects `Sequencer` and verifies `Engine` holds zero timing/trainer fields.
**Where**: `engine/src/ffi.rs`
**Depends on**: T13
**Reuses**: `Engine::commit_pattern` and `Engine::tick`
**Requirement**: DEEP-05, DEEP-06, DEEP-07, DEEP-08, DEEP-16

**Done when**:

- [x] `engine/src/ffi.rs` exports `engine_commit_pattern` and bit-packed `engine_get_tick`, and removes `engine_set_measure_length`, `engine_set_bars`, and `engine_set_step_units`
- [x] All 6 golden audio fingerprints in `engine/src/golden_tests.rs` remain unchanged and pass through `engine_commit_pattern`
- [x] `engine/src/ffi_tests.rs` proves mid-beat pending Tuplet ticks return the active-track bitmask of the step that actually sounded
- [x] `tests/layers.test.ts` checks `Sequencer` holds `trainer: Trainer` and `Engine` holds zero timing/trainer fields
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run tests/layers.test.ts`
- [x] Test count: all Rust tests and `tests/layers.test.ts` pass

**Tests**: unit
**Gate**: quick

**Commit**: `refactor(ffi): expose atomic engine_commit_pattern and bit-packed tick mask`

---

### T15: Migrate TS EnginePort, MetronomeNode, Worklet, and rebuild WASM

**Status**: ✅ Complete
**What**: Update `src/app/ports.ts`, `src/app/transport.ts`, `src/audio/MetronomeNode.ts`, and `src/audio/metronome-processor.ts` to use `commitPattern` + `onTick`, delete `gridMirror`, `TRACK_COUNT`, and `PATTERN_STEPS` from `metronome-processor.ts`, rebuild WASM (`npm run build:wasm`), and update `tests/wasm.test.ts`, `tests/MetronomeNode.test.ts`, `tests/metronome-processor.test.ts`, `tests/app/session.test.ts`, and `tests/app.test.ts` (including a shipped-WASM deferred-Tuplet active-track mask test).
**Where**: `src/audio/metronome-processor.ts`
**Depends on**: T14
**Reuses**: `src/audio/MetronomeNode.ts` transferable message handling and `src/domain/kit.ts`
**Requirement**: DEEP-05, DEEP-06, DEEP-07, DEEP-08, DEEP-09

**Done when**:

- [x] `src/audio/metronome-processor.ts` contains no `gridMirror`, `TRACK_COUNT`, or `PATTERN_STEPS`
- [x] `EnginePort` exposes `commitPattern`, `updateGrid`, and `onTick`, removing `setMeasureLength`, `setBars`, and `setStepUnits`
- [x] `public/pkg/metrorig_audio_bg.wasm` is rebuilt and `tests/wasm.test.ts` pins the new export list and proves mid-beat pending Tuplet tick bitmask accuracy
- [x] Gate check passes: `npm run build && npm run test:rust && npm run test:js && npm run test:mobile`
- [x] Test count: all Rust, JS, and mobile test suites pass

**Tests**: integration
**Gate**: build

**Commit**: `refactor(audio): switch EnginePort and worklet to atomic commit and tick bitmask`

---

### T16: Deepen Pad Slot and Voice modules, split pad/tests.rs, delete dsp/filter.rs

**Status**: ✅ Complete
**What**: Privatize all 22 `pub(super)` fields in `engine/src/instruments/pad/slot.rs` and `engine/src/instruments/pad/voice.rs`, move slot lifecycle and 7-saw/sample-crossing rendering into `Slot` and `Voice`, absorb `low_pass` into `engine/src/instruments/pad/mod.rs` and delete `engine/src/dsp/filter.rs`, and move inline Pad tests to `engine/src/instruments/pad/tests.rs`.
**Where**: `engine/src/instruments/pad/mod.rs`
**Depends on**: T15
**Reuses**: Existing Pad DSP math and `mixes.rs` constants
**Requirement**: DEEP-20, DEEP-21

**Done when**:

- [x] Zero `pub(super)` fields remain in `slot.rs` and `voice.rs`
- [x] `engine/src/instruments/pad/tests.rs` holds the Pad test suite and `pad/mod.rs` stays ≤400 production lines
- [x] `engine/src/dsp/filter.rs` is deleted and removed from `engine/src/dsp/mod.rs`
- [x] AD-017 zero-allocation tests (`pad_59_no_allocation`, `tim_23_no_allocation`) and all 6 golden audio fingerprints pass bit-identically
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml && npx vitest run tests/layers.test.ts`
- [x] Test count: all Rust Pad, golden, and layer tests pass

**Tests**: unit
**Gate**: quick

**Commit**: `refactor(pad): encapsulate Slot and Voice, extract pad/tests.rs, drop dsp/filter.rs`

---

### T17: Deepen Drums and Click instruments and internalize hi-hat choke

**Status**: ✅ Complete
**What**: Replace the nine parallel arrays in `engine/src/instruments/drums.rs` with `[DrumTrack; TRACKS]`, internalize closed-hat-to-open-hat choke inside `Drums::trigger` (removing `HI_HAT_TRACK`, `OPEN_HAT_TRACK`, and `Drums::choke` from `engine/src/engine.rs`), model `Click` modes as an explicit enum in `engine/src/instruments/click.rs`, and migrate white-box field accesses in `engine.rs` and `ffi_tests.rs` to interface tests (with minimal `#[cfg(test)]` helpers only where needed).
**Where**: `engine/src/instruments/drums.rs`
**Depends on**: T16
**Reuses**: Existing `Drums` voice/take fallback and `Click` synth/sample DSP math
**Requirement**: DEEP-22

**Done when**:

- [x] `Drums` uses per-track `DrumTrack` structs with `Option<ActiveVoice>` and `Option<FadingVoice>`, and `Engine` imports neither `HI_HAT_TRACK` nor `OPEN_HAT_TRACK` nor calls `drums.choke`
- [x] `Click` uses an explicit Rust enum for synth vs sample mode with private fields
- [x] Closed-hat choke (both solo and simultaneous closed+open hat) and all 6 golden audio fingerprints pass bit-identically
- [x] Gate check passes: `cargo test --manifest-path engine/Cargo.toml`
- [x] Test count: all Rust instrument, engine, FFI, and golden tests pass

**Tests**: unit
**Gate**: quick

**Commit**: `refactor(instruments): deepen Drums with per-track state and internal choke, enum Click`

---

### T18: Remove crate-wide allow(dead_code) and enforce zero-warning build

**Status**: ✅ Complete
**What**: Remove `#![allow(dead_code)]` from `engine/src/lib.rs`, ensure `Sequencer`, `Drums`, `Click`, and `Engine` keep production fields private and compile with zero warnings under `RUSTFLAGS="-D warnings" cargo check --all-targets` and `cargo test`, and rebuild the release WASM binary (`npm run build`).
**Where**: `engine/src/lib.rs`
**Depends on**: T17
**Reuses**: Existing Rust build and test scripts
**Requirement**: DEEP-23

**Done when**:

- [x] `engine/src/lib.rs` contains no `#![allow(dead_code)]`
- [x] `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets` exits 0
- [x] All 6 golden audio fingerprints in `engine/src/golden_tests.rs` pass bit-identically
- [x] Gate check passes: `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets && npm run build && npm run test:rust && npm run test:js && npm run test:mobile`
- [x] Test count: all Rust, JS, and mobile test suites pass

**Tests**: unit
**Gate**: build

**Commit**: `chore(engine): remove crate-wide allow(dead_code) and verify zero-warning build`

---

### T19: Record AD-033 and synchronize GLOSSARY.md and CONTRIBUTING.md

**Status**: ✅ Complete
**What**: Append `AD-033` to `.specs/STATE.md` documenting the atomic FFI pattern seam, engine-owned tick bitmask, `Sequencer` ownership of `Clock`/`Pattern`/`Trainer`, `StateManager` removal, and deep Pattern domain module, and update `GLOSSARY.md` and `CONTRIBUTING.md` (removing references to `stateManager`, `filter.rs`, and old engine/FFI details); verify with `tests/docs.test.ts` and the full Build gate.
**Where**: `.specs/STATE.md`
**Depends on**: T18
**Reuses**: Existing `AD-NNN` entry format in `.specs/STATE.md` and `tests/docs.test.ts`
**Requirement**: DEEP-24

**Done when**:

- [x] `.specs/STATE.md` records active `AD-033` covering all durable decisions from this refactor
- [x] `GLOSSARY.md` and `CONTRIBUTING.md` reflect the updated modules and file paths
- [x] `tests/docs.test.ts` verifies `AD-033` alongside `AD-028` and all named paths exist
- [x] Gate check passes: `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets && npm run build && npm run test:rust && npm run test:js && npm run test:mobile`
- [x] Test count: all Rust, JS, mobile, and doc tests pass

**Tests**: unit
**Gate**: build

**Commit**: `docs(arch): record AD-033 and sync GLOSSARY and CONTRIBUTING`

---

## Checks

**C1** - `src/domain/layout.ts` exists and `src/domain/pattern.ts` encapsulates immutable meter, cell, figure, and groove transformations (DEEP-01, AC 1)
Proof: run js | ✓ tests/pattern.test.ts > Pattern > deep_01 immutable meter, cell, figure, and groove transformations

**C2** - Every Pattern mutation keeps all 13 tracks aligned to `patternCells` and omits `beatCells` once all beats are straight (DEEP-02, AC 2)
Proof: run js | ✓ tests/pattern.test.ts > Pattern > deep_02 keeps 13 tracks aligned and strips all-straight beatCells

**C3** - `Session` delegates pattern mutations without `JSON.stringify(beatCells)` or synthetic groove layout objects (DEEP-02, AC 3)
Proof: run js | ✓ tests/app/session.test.ts > Session > deep_02 delegates pattern edits without JSON.stringify or fake layout

**C4** - `Editor` renders and interacts without mutating `session.preset.gridData` or fabricating `beatCells: undefined` (DEEP-03, AC 4)
Proof: run js | ✓ tests/app.test.ts > Deep Architecture > deep_03 Editor renders without mutating gridData

**C5** - Dead pre-AD-029 helpers and the legacy numeric overload of `isSustainedStep` are removed while coverage lives on the deep Pattern interface (DEEP-04, AC 5)
Proof: run js | ✓ tests/meter.test.ts > Meter > deep_04 isSustainedStep accepts beatCells without legacy numeric overload

**C6** - `Transport`, `MetronomeNode`, `metronome-processor.ts`, and `ffi.rs` commit measure length, bars, step units, and all 13 grids atomically while retaining `updateGrid` for single-track edits (DEEP-05, AC 1)
Proof: run js | ✓ tests/MetronomeNode.test.ts > MetronomeNode > deep_05 commitPattern packs units and 13 grids in one transferable message

**C7** - Compiled WASM exports `engine_commit_pattern` and omits `engine_set_measure_length`, `engine_set_bars`, and `engine_set_step_units` (DEEP-06, AC 2)
Proof: run js | ✓ tests/wasm.test.ts > Shipped WASM > deep_06 exports atomic commit and omits split meter setters

**C8** - `Engine` computes the 13-bit active-track bitmask on tick and `metronome-processor.ts` holds no `gridMirror`, `TRACK_COUNT`, or `PATTERN_STEPS` (DEEP-07, AC 3 & AC 4)
Proof: run js | ✓ tests/metronome-processor.test.ts > Worklet > deep_07 unpacks engine tick bitmask without gridMirror

**C9** - During a deferred mid-beat Tuplet re-lay, ticks before beat end report the active tracks of the step that actually sounded (DEEP-08, AC 5)
Proof: run rust | test ffi::tests::deep_08_pending_tuplet_tick_reports_sounding_tracks ... ok

**C10** - Committing an unchanged atomic pattern layout during playback is idempotent and preserves the active beat and Tuplet layout (DEEP-09, AC 6)
Proof: run rust | test sequencer::tests::deep_09_idempotent_commit_preserves_tuplet_beat ... ok

**C11** - `src/app/stateManager.ts` and TS `PracticeLog` interface are removed, `Session` receives `Database` directly, and `database.ts` still creates `practice_logs` on upgrade (DEEP-10, AC 1)
Proof: run js | ✓ tests/state.test.ts > Storage and Session state > deep_10 removes StateManager and PracticeLog TS while preserving store upgrade

**C12** - `Transport` exclusively owns engine init, retry, playback commands, and `isAudioInit` guards (DEEP-11, AC 2)
Proof: run js | ✓ tests/app/session.test.ts > Session > deep_11 Transport owns engine init retry and playback guards

**C13** - `session.improv` owns all Improv reads, commands, and Pad volume gain scaling with the five `Session` pass-throughs removed (DEEP-12, AC 3)
Proof: run js | ✓ tests/app/session.test.ts > Session > deep_12 session.improv owns reads, commands, and pad gain scaling

**C14** - `src/main.ts` exports `bootApp`, wires `Database` directly into `Session`, and stays ≤150 lines (DEEP-13, AC 4)
Proof: run js | ✓ tests/layers.test.ts > Layers > deep_13 main.ts exports bootApp within 150 lines

**C15** - `Sequencer` owns `Clock`, `Pattern`, and pure `Trainer`; `Engine` holds only 4 fields and zero dead `current_sample_index` (DEEP-14, AC 1)
Proof: run rust | test sequencer::tests::deep_14_sequencer_drives_tuplets_and_trainer_without_engine ... ok

**C16** - `Pattern` stores deferred re-lay state in a single `Option<PendingLayout>` value (DEEP-15, AC 2)
Proof: run rust | test sequencer::pattern::tests::deep_15_pending_layout_stages_and_promotes_atomically ... ok

**C17** - `tests/layers.test.ts` verifies `Sequencer` holds `trainer: Trainer`, `Engine` holds zero timing/trainer fields, `Trainer` stays decoupled, Rust files ≤400 prod lines, and downward layer rules hold (DEEP-16, AC 3)
Proof: run js | ✓ tests/layers.test.ts > Layers > the Sequencer holds the Trainer in one field and Engine holds no timing state

**C18** - `Session.displayBpm` and `Session.catalog` drive `Header` and `Stadium` with cached tick BPM cleared on Stop and preset load (DEEP-17, AC 1, AC 2 & AC 3)
Proof: run js | ✓ tests/app/session.test.ts > Session > deep_17 displayBpm precedence and pre-encoded catalog entries

**C19** - `Stadium` preserves raw typed Trainer text while invalid (L-045) and `Editor` drives `trainerDot` solely from `Session` (DEEP-18, AC 4)
Proof: run js | ✓ tests/app.test.ts > Deep Architecture > deep_18 Stadium keeps raw trainer text and Editor drives trainerDot from Session

**C20** - `Editor` updates Mute/Solo and playback DOM in place without rebuilding the step grid container (DEEP-19, AC 5)
Proof: run js | ✓ tests/app.test.ts > Deep Architecture > deep_19 Editor preserves step-cell DOM nodes on mix and playback updates

**C21** - `Pad` `Slot` and `Voice` keep all fields private and Pad tests run from `engine/src/instruments/pad/tests.rs` (DEEP-20, AC 1 & AC 2)
Proof: run rust | test instruments::pad::tests::pad_23_renders_while_stopped ... ok

**C22** - `engine/src/dsp/filter.rs` is deleted while Pad preserves zero audio-thread allocations (AD-017) (DEEP-21, AC 3)
Proof: run rust | test instruments::pad::tests::pad_59_no_allocation ... ok

**C23** - `Drums` uses per-track structs with internal hi-hat choke and `Click` uses an explicit enum (DEEP-22, AC 1 & AC 2)
Proof: run rust | test instruments::drums::tests::deep_22_closed_hat_chokes_open_hat_internally ... ok

**C24** - Crate-wide `#![allow(dead_code)]` is removed and `cargo check --all-targets` passes with zero warnings (DEEP-23, AC 3)
Proof: `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets`

**C25** - Golden audio fingerprints stay bit-identical across all 6 scenarios (DEEP-23, AC 3)
Proof: run rust | test golden_tests::drums_with_takes_and_dynamics ... ok

**C26** - `.specs/STATE.md` records `AD-033` and `GLOSSARY.md` + `CONTRIBUTING.md` pass `tests/docs.test.ts` (DEEP-24, AC 1 & AC 2)
Proof: run js | ✓ tests/docs.test.ts > Docs > STATE records AD-033 for deep architecture

**C27** - Mobile and portrait desktop layouts keep passing after Editor/Stadium/Header refactors (DEEP-17..19)
Proof: run mobile | ✓ tests/mobile/phone.test.ts

**C28** - `Header`, `Stadium`, and `Editor` render `session.displayBpm` and `session.catalog` without `factory:`/`song:`/`user:` prefixes or `startBpmFor` imports (DEEP-17, AC 1, AC 2 & AC 3)
Proof: run js | ✓ tests/app.test.ts > Deep Architecture > deep_17 Header, Stadium, and Editor consume Session displayBpm and catalog without prefixes

**C29** - `Pad` `Slot` and `Voice` declare zero `pub` fields and Pad tests live in `engine/src/instruments/pad/tests.rs` (DEEP-20, AC 1 & AC 2)
Proof: run js | ✓ tests/layers.test.ts > Layers > deep_20 Pad Slot and Voice keep all fields private and tests live in pad/tests.rs

**C30** - `engine/src/dsp/filter.rs` is deleted and removed from `engine/src/dsp/mod.rs` (DEEP-21, AC 3)
Proof: run js | ✓ tests/layers.test.ts > Layers > deep_21 dsp/filter.rs is deleted and removed from dsp/mod.rs

**C31** - `Engine` drops `HI_HAT_TRACK`, `OPEN_HAT_TRACK`, and `drums.choke` and `Click` defines an explicit `ClickMode` enum with private fields (DEEP-22, AC 1 & AC 2)
Proof: run js | ✓ tests/layers.test.ts > Layers > deep_22 Engine drops hi-hat choke symbols and Click uses explicit enum

**C32** - `Click` enum switches cleanly between synth and sample modes (DEEP-22, AC 2)
Proof: run rust | test instruments::click::tests::click_enum_switches_between_synth_and_sample_cleanly ... ok

**C33** - `engine/src/lib.rs` removes `#![allow(dead_code)]` and `Engine`, `Sequencer`, `Drums`, and `Click` keep production fields private (DEEP-23, AC 3)
Proof: run js | ✓ tests/layers.test.ts > Layers > deep_23 lib.rs removes allow(dead_code) and core structs keep fields private

---

## Handoff

**Settled mid-build:** none
**Dispatched:** Batch 1 (Phases 1-2: T1-T8) at 2709c3e -> returned (d231300); Batch 2 (Phases 3-4: T9-T15) at d231300 -> returned (1208a1b); Batch 3 (Phases 5-6: T16-T19) at 1208a1b -> returned (5858449); Verifier at 5858449 -> returned
**Walked:** none
