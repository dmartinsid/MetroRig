# deep-architecture proofs

**HEAD**: 6ca396f
**Tree**: clean
**Shell**: /bin/sh
**Result**: 34 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run js / ✓ tests/pattern.test.ts > Pattern > deep_01 immutable meter, cell, figure, and groove transformations` | pass |
| C2 | `run js / ✓ tests/pattern.test.ts > Pattern > deep_02 keeps 13 tracks aligned and strips all-straight beatCells` | pass |
| C3 | `run js / ✓ tests/app/session.test.ts > Session > deep_02 delegates pattern edits without JSON.stringify or fak` | pass |
| C4 | `run js / ✓ tests/app.test.ts > Deep Architecture > deep_03 Editor renders without mutating gridData` | pass |
| C5 | `run js / ✓ tests/meter.test.ts > Meter > deep_04 isSustainedStep accepts beatCells without legacy numeric over` | pass |
| C6 | `run js / ✓ tests/MetronomeNode.test.ts > MetronomeNode > deep_05 commitPattern packs units and 13 grids in one` | pass |
| C7 | `run js / ✓ tests/wasm.test.ts > Shipped WASM > deep_06 exports atomic commit and omits split meter setters` | pass |
| C8 | `run js / ✓ tests/metronome-processor.test.ts > Worklet > deep_07 unpacks engine tick bitmask without gridMirro` | pass |
| C9 | `run rust / test ffi::tests::deep_08_pending_tuplet_tick_reports_sounding_tracks ... ok` | pass |
| C10 | `run rust / test sequencer::tests::deep_09_idempotent_commit_preserves_tuplet_beat ... ok` | pass |
| C11 | `run js / ✓ tests/state.test.ts > Storage and Session state > deep_10 removes StateManager and PracticeLog TS w` | pass |
| C12 | `run js / ✓ tests/app/session.test.ts > Session > deep_11 Transport owns engine init retry and playback guards` | pass |
| C13 | `run js / ✓ tests/app/session.test.ts > Session > deep_12 session.improv owns reads, commands, and pad gain sca` | pass |
| C14 | `run js / ✓ tests/layers.test.ts > Layers > deep_13 main.ts exports bootApp within 150 lines` | pass |
| C15 | `run rust / test sequencer::tests::deep_14_sequencer_drives_tuplets_and_trainer_without_engine ... ok` | pass |
| C16 | `run rust / test sequencer::pattern::tests::deep_15_pending_layout_stages_and_promotes_atomically ... ok` | pass |
| C17 | `run js / ✓ tests/layers.test.ts > Layers > the Sequencer holds the Trainer in one field and Engine holds no ti` | pass |
| C18 | `run js / ✓ tests/app/session.test.ts > Session > deep_17 displayBpm precedence and pre-encoded catalog entries` | pass |
| C19 | `run js / ✓ tests/app.test.ts > Deep Architecture > deep_18 Stadium keeps raw trainer text and Editor drives tr` | pass |
| C20 | `run js / ✓ tests/app.test.ts > Deep Architecture > deep_19 Editor preserves step-cell DOM nodes on mix and pla` | pass |
| C21 | `run rust / test instruments::pad::tests::pad_23_renders_while_stopped ... ok` | pass |
| C22 | `run rust / test instruments::pad::tests::pad_59_no_allocation ... ok` | pass |
| C23 | `run rust / test instruments::drums::tests::deep_22_closed_hat_chokes_open_hat_internally ... ok` | pass |
| C24 | `RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets` | pass |
| C25 | `run rust / test golden_tests::drums_with_takes_and_dynamics ... ok` | pass |
| C26 | `run js / ✓ tests/docs.test.ts > Docs > STATE records AD-033 for deep architecture` | pass |
| C27 | `run mobile / ✓ tests/mobile/phone.test.ts` | pass |
| C28 | `run js / ✓ tests/app.test.ts > Deep Architecture > deep_17 Header, Stadium, and Editor consume Session display` | pass |
| C29 | `run js / ✓ tests/layers.test.ts > Layers > deep_20 Pad Slot and Voice keep all fields private and tests live i` | pass |
| C30 | `run js / ✓ tests/layers.test.ts > Layers > deep_21 dsp/filter.rs is deleted and removed from dsp/mod.rs` | pass |
| C31 | `run js / ✓ tests/layers.test.ts > Layers > deep_22 Engine drops hi-hat choke symbols and Click uses explicit e` | pass |
| C32 | `run rust / test instruments::click::tests::click_enum_switches_between_synth_and_sample_cleanly ... ok` | pass |
| C33 | `run js / ✓ tests/layers.test.ts > Layers > deep_23 lib.rs removes allow(dead_code) and core structs keep field` | pass |
| Build | `npm run build` | pass |

## Output

`Run js` - exit 0

```
    at run (file:///home/deivid/Projects/Github/MetroRig/node_modules/vitest/dist/chunks/runtime-runBaseTests.oAvMKtQC.js:105:3)

stderr | tests/app.test.ts > Improv > tim_30 brackets each load, so its files reach the notes once all have come or failed
Failed to load /pads/choir/Fs3.flac: Error: 404
    at MockMetronomeNode.<anonymous> (/home/deivid/Projects/Github/MetroRig/tests/app.test.ts:3312:52)
    at MockMetronomeNode.mockCall (file:///home/deivid/Projects/Github/MetroRig/node_modules/@vitest/spy/dist/index.js:50:17)
    at MockMetronomeNode.spy [as padLoad] (file:///home/deivid/Projects/Github/MetroRig/node_modules/tinyspy/dist/index.js:42:80)
    at /home/deivid/Projects/Github/MetroRig/src/app/improv.ts:84:29
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
Failed to load /pads/choir/Fs3.flac: Error: 404
    at MockMetronomeNode.<anonymous> (/home/deivid/Projects/Github/MetroRig/tests/app.test.ts:3312:52)
    at MockMetronomeNode.mockCall (file:///home/deivid/Projects/Github/MetroRig/node_modules/@vitest/spy/dist/index.js:50:17)
    at MockMetronomeNode.spy [as padLoad] (file:///home/deivid/Projects/Github/MetroRig/node_modules/tinyspy/dist/index.js:42:80)
    at /home/deivid/Projects/Github/MetroRig/src/app/improv.ts:84:29
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
```

`Run rust` - exit 0

```
test instruments::pad::tests::tim_16_notes_within_5_cents ... ok
test instruments::pad::tests::tim_20_default_peak ... ok
test instruments::pad::tests::tim_30_synth_holds_while_loading ... ok

test result: ok. 174 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 204.91s


running 0 tests

test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

   Compiling metrorig_audio v1.0.0 (/home/deivid/Projects/Github/MetroRig/engine)
    Finished `test` profile [optimized + debuginfo] target(s) in 3.54s
     Running unittests src/lib.rs (engine/target/debug/deps/metrorig_audio-e3c84ac815f4f448)
   Doc-tests metrorig_audio
```

`Run mobile` - exit 0

```
 ✓ tests/mobile/phone.test.ts > Mobile App > mob_03 stadium orbs and tempo buttons inside the panel at 360 452ms
 ✓ tests/mobile/phone.test.ts > Mobile App > mob_04 touch targets 44 px and step cells 32 px
 ✓ tests/mobile/phone.test.ts > Mobile App > mob_04 touch targets 44 px and step cells 32 px 7320ms
 ✓ tests/mobile/phone.test.ts > Mobile App > prt_01 no sideways page scroll on portrait desktop windows 4383ms
 ✓ tests/mobile/phone.test.ts > Mobile App > prt_02 compact header and fixed bottom tab bar on portrait desktop 4562ms
 ✓ tests/mobile/phone.test.ts > Mobile App > prt_03 stadium full-width panel, square clock and fixed play on 9:16 desktop 1875ms
 ✓ tests/mobile/phone.test.ts > Mobile App > prt_04 editor single column, transport bar, one-row palette and sticky grid on portrait desktop 7271ms
 ✓ tests/mobile/phone.test.ts > Mobile App > prt_05 touch targets 44 px, step cells 32 px and fields 16 px on portrait desktop 3524ms
 ✓ tests/mobile/phone.test.ts > Mobile App > prt_06 last element clears the fixed bars on portrait desktop 3199ms
 ✓ tests/mobile/phone.test.ts > Mobile App > prt_07 desktop windows wider than 3:4 keep the desktop layout 3689ms

 Test Files  1 passed (1)
      Tests  39 passed (39)
   Start at  23:51:47
   Duration  86.48s (transform 93ms, setup 0ms, collect 353ms, tests 85.91s, environment 0ms, prepare 53ms)
```

`RUSTFLAGS="-D warnings" cargo check --manifest-path engine/Cargo.toml --all-targets` - exit 0

```
Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.00s
```
