# deep-architecture verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 5858449
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `tests/pattern.test.ts` `deep_01 immutable meter, cell, figure, and groove transformations` | yes |
| C2 | `tests/pattern.test.ts` `deep_02 keeps 13 tracks aligned and strips all-straight beatCells` | yes |
| C3 | `tests/app/session.test.ts` `deep_02 delegates pattern edits without JSON.stringify or fake layout` | no - exercises editStep and setTimeSignature only; never covers applyGroove or saveGroove and never asserts src/app/session.ts omits JSON.stringify on beatCells and synthetic layout objects |
| C4 | `tests/app.test.ts` `deep_03 Editor renders without mutating gridData` | no - proves frozen gridData is not mutated on render, but does not test grid interaction or assert src/ui/editor.ts omits synthetic beatCells: undefined objects |
| C5 | `tests/meter.test.ts` `deep_04 isSustainedStep accepts beatCells without legacy numeric overload` | no - checks isSustainedStep arity and beatCells behavior only; never asserts barOfStep, stepInBar, barSteps, writeBar, and applyFigure are removed from src/domain/pattern.ts |
| C6 | `tests/MetronomeNode.test.ts` `deep_05 commitPattern packs units and 13 grids in one transferable message` | yes |
| C7 | `tests/wasm.test.ts` `deep_06 exports atomic commit and omits split meter setters` | yes |
| C8 | `tests/metronome-processor.test.ts` `deep_07 unpacks engine tick bitmask without gridMirror` | yes |
| C9 | `engine/src/ffi_tests.rs` `ffi::tests::deep_08_pending_tuplet_tick_reports_sounding_tracks` | yes |
| C10 | `engine/src/sequencer/tests.rs` `sequencer::tests::deep_09_idempotent_commit_preserves_tuplet_beat` | yes |
| C11 | `tests/state.test.ts` `deep_10 removes StateManager and PracticeLog TS while preserving store upgrade` | yes |
| C12 | `tests/app/session.test.ts` `deep_11 Transport owns engine init retry and playback guards` | no - tests runtime init retry and pre-init guarding through Session, but would still pass if Session checked isAudioInit or called engine.start/stop/setBpm/restartPattern directly |
| C13 | `tests/app/session.test.ts` `deep_12 session.improv owns reads, commands, and pad gain scaling` | yes |
| C14 | `tests/layers.test.ts` `deep_13 main.ts exports bootApp within 150 lines` | yes |
| C15 | `engine/src/sequencer/tests.rs` `sequencer::tests::deep_14_sequencer_drives_tuplets_and_trainer_without_engine` | yes |
| C16 | `engine/src/sequencer/pattern.rs` `sequencer::pattern::tests::deep_15_pending_layout_stages_and_promotes_atomically` | yes |
| C17 | `tests/layers.test.ts` `the Sequencer holds the Trainer in one field and Engine holds no timing state` | yes |
| C18 | `tests/app/session.test.ts` `deep_17 displayBpm precedence and pre-encoded catalog entries` | no - Node-only Session test; does not verify Header, Stadium, and Editor consume session.displayBpm and session.catalog without prefix construction or duplicated tempo precedence |
| C19 | `tests/app.test.ts` `deep_18 Stadium keeps raw trainer text and Editor drives trainerDot from Session` | yes |
| C20 | `tests/app.test.ts` `deep_19 Editor preserves step-cell DOM nodes on mix and playback updates` | yes |
| C21 | `engine/src/instruments/pad/tests.rs` `instruments::pad::tests::pad_23_renders_while_stopped` | no - proves Pad tests run from pad/tests.rs, but would still pass if Slot and Voice fields in slot.rs and voice.rs remained pub(super) instead of private |
| C22 | `engine/src/instruments/pad/tests.rs` `instruments::pad::tests::pad_59_no_allocation` | no - proves zero audio-thread allocations in Pad, but never asserts engine/src/dsp/filter.rs is deleted |
| C23 | `engine/src/instruments/drums.rs` `instruments::drums::tests::deep_22_closed_hat_chokes_open_hat_internally` | no - proves internal hi-hat choke in Drums, but does not verify Click's explicit enum mode or that Engine removed HI_HAT_TRACK, OPEN_HAT_TRACK, and drums.choke |
| C24 | `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets` | no - verifies zero compiler warnings, but would still pass if crate-wide #![allow(dead_code)] remained in engine/src/lib.rs |
| C25 | `engine/src/golden_tests.rs` `golden_tests::drums_with_takes_and_dynamics` | yes |
| C26 | `tests/docs.test.ts` `STATE records AD-033 for deep architecture` | yes |
| C27 | `tests/mobile/phone.test.ts` `tests/mobile/phone.test.ts` | yes |
| C28 | `tests/app.test.ts` `deep_17 Header, Stadium, and Editor consume Session displayBpm and catalog without prefixes` | yes (added by 4c33292) |
| C29 | `tests/layers.test.ts` `deep_20 Pad Slot and Voice keep all fields private and tests live in pad/tests.rs` | yes (added by 4c33292) |
| C30 | `tests/layers.test.ts` `deep_21 dsp/filter.rs is deleted and removed from dsp/mod.rs` | yes (added by 4c33292) |
| C31 | `tests/layers.test.ts` `deep_22 Engine drops hi-hat choke symbols and Click uses explicit enum` | yes (added by 4c33292) |
| C32 | `engine/src/instruments/click.rs` `instruments::click::tests::click_enum_switches_between_synth_and_sample_cleanly` | yes (added by 4c33292) |
| C33 | `tests/layers.test.ts` `deep_23 lib.rs removes allow(dead_code) and core structs keep fields private` | yes (added by 4c33292) |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| `applyGroove` silently wipes all drum tracks and retains tuplet `beatCells` when given an empty `beatCells: []` array | Own example against `src/domain/pattern.ts:312,330` at `5858449`: `applyGroove` on a `[4, 3, 4, 4]` 4/4 bar with `{ measureLength: 16, beatCells: [], gridData: { 1: [1,0,0,0,...] } }` evaluates `n % 0 === NaN`, leaving `beatCells: [[4, 3, 4, 4]]` (`layoutChanged: false`) and writing 15 zeros to track 1 | Treat empty (or invalid) `groove.beatCells` as absent (`groove.beatCells?.length ? groove.beatCells : undefined`) in `src/domain/pattern.ts` and add a unit test in `tests/pattern.test.ts` | `09eae1c` (C1) |
| `Session.displayBpm` jumps to `preset.bpm` instead of holding the live Trainer start BPM when Trainer is disabled during playback before the first tick | Own example against `src/app/session.ts:155-160,388-390` at `5858449`: starting Play with `preset.bpm = 120` and Trainer `startBpm = 90`, then calling `setTrainer({ ...trainer, enabled: false })` before the first tick sets `rampedBpm = 90` (engine keeps playing at 90 and `stepBpm(1)` moves to 91), yet `session.displayBpm` returns `120` | Consult `this.rampedBpm` in `Session.displayBpm` before falling back to `startBpmFor(this._preset)`, and assert this transition in `tests/app/session.test.ts` | `09eae1c` (C18) |
| C3 passes even if `Session` still uses `JSON.stringify(beatCells)` or synthetic groove layouts, and omits `applyGroove`/`saveGroove` | `tests/app/session.test.ts:1100-1139` (`deep_02`) never calls `applyGroove` or `saveGroove` and never checks `src/app/session.ts` for `JSON.stringify` or synthetic layout literals | Extend C3's test to exercise `applyGroove` and `saveGroove` delegation and assert `src/app/session.ts` contains no `JSON.stringify` on `beatCells` or synthetic `{ beatCells: ... }` groove layout objects | `4c33292` (C3) |
| C4 does not verify Editor cell interaction or absence of synthetic `{ beatCells: undefined }` objects | `tests/app.test.ts:4534-4599` (`deep_03`) freezes `gridData` for render only; spreading `{ ...frozenPreset, beatCells: undefined }` does not throw and no cell click is exercised | Extend `deep_03` in `tests/app.test.ts` to click a rendered `.step-cell` (asserting `editStep` is called without mutating `frozenGrid`) and assert `src/ui/editor.ts` contains no `beatCells: undefined` literal | `4c33292` (C4) |
| C5 never verifies removal of dead pre-AD-029 Pattern exports | `tests/meter.test.ts:33-52` (`deep_04`) only imports `isSustainedStep` and never inspects `src/domain/pattern.ts` exports | Assert in C5's test (or a paired domain check) that `barOfStep`, `stepInBar`, `barSteps`, `writeBar`, and `applyFigure` are absent from `src/domain/pattern.ts` exports | `4c33292` (C5) |
| C12 does not prove `Transport` exclusively owns `isAudioInit` and engine transport commands | `tests/app/session.test.ts:1141-1185` (`deep_11`) only observes runtime calls on `FakeEngine` and would pass if `Session` checked `isAudioInit` or invoked `engine.start/stop/setBpm/restartPattern` directly | Assert `src/app/session.ts` contains no `isAudioInit` reference and holds no direct `EnginePort` transport calls (and cover `restartPattern` through `Transport` in `deep_11`) | `4c33292` (C12) |
| C18 only tests `Session` in Node and does not verify `Header`, `Stadium`, and `Editor` UI wiring | `tests/app/session.test.ts:1221-1294` (`deep_17`) runs under `@vitest-environment node`; `tests/app.test.ts` has no test asserting UI screens consume `displayBpm`/`catalog` without prefix construction or duplicated tempo precedence | Add UI integration coverage in `tests/app.test.ts` verifying `Header` and `Stadium` render `session.displayBpm` across play/tick/stop/preset-load and asserting `src/ui/header.ts`, `src/ui/stadium.ts`, and `src/ui/editor.ts` contain no `factory:`/`song:`/`user:` prefixes or `startBpmFor` imports | `4c33292` (C28) |
| C21 does not prove `Slot` and `Voice` fields in `pad/` are private | `engine/src/instruments/pad/tests.rs:1769-1797` (`pad_23_renders_while_stopped`) tests rendering behavior only and passes even if `slot.rs` and `voice.rs` declare `pub(super)` struct fields | Add a structural check (e.g. in `tests/layers.test.ts`) asserting zero `pub` or `pub(super)` fields in `Slot` (`engine/src/instruments/pad/slot.rs`) and `Voice` (`engine/src/instruments/pad/voice.rs`) and that `engine/src/instruments/pad/tests.rs` exists | `4c33292` (C29) |
| C22 does not prove `engine/src/dsp/filter.rs` is deleted | `engine/src/instruments/pad/tests.rs:559-592` (`pad_59_no_allocation`) checks audio-thread allocation count only and passed before `filter.rs` was removed | Assert `!fs.existsSync('engine/src/dsp/filter.rs')` and absence of `mod filter` in `engine/src/dsp/mod.rs` (e.g. in `tests/layers.test.ts` or a dedicated check alongside `pad_59_no_allocation`) | `4c33292` (C30) |
| C23 only tests `Drums` hi-hat choke and does not prove `Click` enum mode or `Engine` cleanup | `engine/src/instruments/drums.rs:254-286` (`deep_22_closed_hat_chokes_open_hat_internally`) does not touch `Click` or `Engine` | Cover `Click`'s `enum ClickMode` (linking `instruments::click::tests::click_enum_switches_between_synth_and_sample_cleanly` or a structural check) and assert `engine/src/engine.rs` does not reference `HI_HAT_TRACK`, `OPEN_HAT_TRACK`, or `drums.choke` | `4c33292` (C31, C32) |
| C24 would still pass if crate-wide `#![allow(dead_code)]` remained in `engine/src/lib.rs` | `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets` passes more easily when `#![allow(dead_code)]` is present, and no test asserts its removal | Assert `engine/src/lib.rs` contains no `allow(dead_code)` (e.g. in `tests/layers.test.ts`) and keep `Sequencer`/`Drums`/`Click` struct fields private | `4c33292` (C33) |
