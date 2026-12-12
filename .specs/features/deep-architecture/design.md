# Deep Architecture Design

**Spec**: `.specs/features/deep-architecture/spec.md`
**Context**: `.specs/features/deep-architecture/context.md`
**Status**: Approved

---

## Architecture Overview

MetroRig keeps its two downward-only layer stacks (AD-028) and deepens seven internal seams across TypeScript and Rust. Three central seams (Pattern in `domain`, the cross-stack Engine seam across `app`/`audio`/`ffi`, and `Sequencer` in Rust) were shaped via parallel **Design It Twice** exploration.

```mermaid
flowchart TB
  subgraph TS["src/ (TypeScript)"]
    MAIN["main.ts (bootApp)"] --> UI
    UI["ui/ header · editor · stadium · grooves · improv"] --> APP
    UI --> DOM
    subgraph APP["app/"]
      SES["Session (displayBpm, catalog, Database)"]
      TR["Transport (sole engine lifecycle owner)"]
      IMP["Improv (public read + command seam)"]
      SES --> TR
      SES --> IMP
    end
    APP --> DATA["data/ factory"]
    APP --> ST["storage/ database · preferences"]
    APP --> AU["audio/ MetronomeNode · processor · visualSync"]
    DOM["domain/ pattern (deep seam) + layout (geometry kernel) + meter · preset · kit · chords · songs · mix"]
    APP --> DOM
    DATA --> DOM
    ST --> DOM
    AU --> DOM
  end
  AU -. "COMMIT_PATTERN / UPDATE_GRID -> extern C\nTICK (packed index + 13-bit mask)" .-> FFI
  subgraph RS["engine/src/ (Rust crate metrorig_audio)"]
    FFI["ffi.rs (atomic commit + bit-packed tick)"] --> ENG["engine.rs (4 fields: sequencer, click, drums, pad)"]
    ENG --> SEQ["sequencer/ Sequencer (owns Clock, Pattern+PendingLayout, pure Trainer, last_tick)"]
    ENG --> INS["instruments/ Click(enum) · Drums([DrumTrack;13], internal choke) · Pad(private Slot/Voice)"]
    INS --> DSP["dsp/ sample · chorus · reverb"]
  end
```

### Design It Twice Selections

1. **Pattern module (C1)**: Selected **Pure Immutable Value Transformations** (`src/domain/pattern.ts` + geometry kernel `src/domain/layout.ts`) over a stateful class facade. Plain `Preset` objects pass cleanly through IndexedDB without wrapper sync; `changeTimeSignature` runs speculatively before `dialogs.confirm`; every edit returns `{ changed, pattern, layoutChanged }`; `CellLocation` includes `span` so `Stadium.renderTick` avoids allocating a full `BarView`.
2. **Cross-stack Engine seam (C2)**: Selected a **hybrid of domain-shaped `EnginePort` + packed flat binary wire + bit-packed `engine_get_tick`**. `Transport` calls `commitPattern(PatternSnapshot)` with domain types; `MetronomeNode` packs row 0 (`stepUnits`) + rows 1..13 (`grids`) into one transferable `Uint8Array`; `metronome-processor.ts` drops `gridMirror`, `TRACK_COUNT`, and `PATTERN_STEPS` completely; `engine_get_tick(ptr, out_bpm) -> i32` packs `((active_mask as i32) << 8) | (index & 0xFF)` with zero new WASM pointers or `heapU32` views.
3. **Rust `Sequencer` module (C4)**: Selected **Tick-Owning `Sequencer` with direct methods and `StepEvent`**. `Sequencer` owns `Clock`, `Pattern` (`Option<PendingLayout>`), pure `Trainer`, `playing`, and `last_tick: Option<Tick>`, shrinking `Engine` to 4 fields (`sequencer`, `click`, `drums`, `pad`). Because Q3 retires `engine_set_measure_length`, `engine_set_bars`, and `engine_set_step_units`, `Sequencer` exposes only `commit_pattern`, `update_grid`, and `restart_pattern` (zero redundant setters, zero dead code).

---

## Code Reuse Analysis

### Existing Modules to Leverage

| Module | Location | How to Use |
| ------ | -------- | ---------- |
| Cell geometry & nearest-cell resampler | `src/domain/layout.ts` | Keep as internal beat-cell geometry kernel; re-export needed read primitives from `src/domain/pattern.ts` |
| Meter & track mix primitives | `src/domain/meter.ts`, `src/domain/mix.ts` | Remove legacy numeric overload of `isSustainedStep`; keep `audibleSteps` and `isAudible` unchanged |
| IndexedDB & localStorage adapters | `src/storage/database.ts`, `src/storage/preferences.ts` | Remove dead `PracticeLog` methods; inject `Database` and `PreferenceStore` directly into `Session` |
| Audio timing delay | `src/audio/visualSync.ts` | Keep unchanged inside `Session` / `Transport` tick path |
| Golden audio fingerprint suite | `engine/src/golden_tests.rs` | Switch setup calls to `engine_commit_pattern`; keep all 6 expected FNV-1a 64-bit hashes untouched |
| Layer & doc guards | `tests/layers.test.ts`, `tests/docs.test.ts` | Update `Sequencer` Trainer check in `layers.test.ts`; keep all layer rules and 400-line Rust cap enforced |

### Integration Points

| System | Integration Method |
| ------ | ------------------ |
| WASM build | `npm run build:wasm` rebuilds `public/pkg/metrorig_audio_bg.wasm` with `engine_commit_pattern` and bit-packed `engine_get_tick` |
| IndexedDB (`metrorig_db` v2) | Keep `practice_logs` store creation inside `onupgradeneeded` so existing user databases stay untouched |
| `localStorage` | Same 4 keys (`metrorig_view_mode`, `metrorig_click_sound`, `metrorig_pad_timbre`, `metrorig_pad_volume`), read/written solely by `Session` and `Improv` |
| `tests/wasm.test.ts` | Pin the new WASM export list explicitly instead of `kept_591f031.json` |

---

## Modules & Interfaces

### 1. Deep Pattern & Beat-cell Module (C1: `DEEP-01`..`DEEP-04`)

- **Purpose**: Single owner of all Cell, Beat-cell, Tuplet, meter-change, figure-stamping, groove-apply/extract, and pattern-normalization rules.
- **Location**: `src/domain/pattern.ts` (primary seam) + `src/domain/layout.ts` (geometry & resampling kernel, preserved per `GLOSSARY.md` / `tests/docs.test.ts`).
- **Interfaces (`src/domain/pattern.ts`)**:
  - Constants: `FIGURES`, `MAX_BAR_CELLS = 48`, `MAX_PATTERN_CELLS = 192`, `MAX_MEASURE_STEPS = 32`.
  - Pure transformations (never mutate inputs; enforce 13 tracks × `patternCells` and omit all-straight `beatCells`):
    - `normalizePattern(input: PatternInput): Pattern`
    - `editCell(pattern: PatternInput, edit: { bar: number; cell: number; trackId: number; figure?: Figure | null }): EditOutcome` (`{ changed: true; pattern: Pattern; layoutChanged: boolean } | { changed: false; reason }`)
    - `changeTimeSignature(pattern: PatternInput, numerator: number, denominator: number): TimeSignatureOutcome` (`{ status: 'changed'; pattern: Pattern; layoutChanged: boolean; droppedBars: number } | { status: 'too-long' | 'unchanged' | 'invalid' }`)
    - `applyGroove(pattern: PatternInput, bar: number, groove: GroovePattern): GrooveOutcome`
    - `extractGroove(pattern: PatternInput, bar: number): GroovePattern`
  - Pure read queries:
    - `readBar(pattern: PatternInput, bar: number): BarView` (`bar`, `cellCount`, `hasTuplet`, `allowsTuplets`, `beatCells`, `beats`, `cells` with `span`, `tracks` sliced per track id)
    - `locateCell(pattern: PatternInput, cell: number): CellLocation | null` (`bar`, `beat`, `index`, `cells`, `inBar`, `span`)
    - `stepUnits(pattern: PatternInput): Uint8Array`, `patternCells(pattern: PatternInput): number`, `barCount(pattern: PatternInput): number`, `isTupletSignature(sig: string | undefined): boolean`
- **Removed dead helpers**: `barOfStep`, `stepInBar`, `barSteps`, `writeBar`, `applyFigure`, `fitBar`, `patternLength` (in `pattern.ts`); numeric overload of `isSustainedStep` (in `meter.ts`, keeping only `isSustainedStep(steps, step, beatCells)`).
- **Dependencies**: `src/domain/meter.ts`, `src/domain/kit.ts`, `src/domain/layout.ts`.
- **Callers simplified**: `preset.ts` delegates `fitLayout`/`fitBars`/`completeKit` to `normalizePattern`; `Session` drops `JSON.stringify(beatCells)` and fake groove layout objects; `Editor` and `Stadium` read `readBar`/`locateCell` with zero `gridData` mutation and zero `{ beatCells: undefined }`.

### 2. Cross-Stack Engine Seam (C2: `DEEP-05`..`DEEP-09`)

- **Purpose**: Atomic layout + 13-track pattern commit and zero-allocation engine-owned active-track bitmask on every tick.
- **Location**: `src/app/ports.ts`, `src/app/transport.ts`, `src/audio/MetronomeNode.ts`, `src/audio/metronome-processor.ts`, `engine/src/ffi.rs`.
- **Interfaces**:
  - `EnginePort` (`src/app/ports.ts`):
    - Removes `setMeasureLength`, `setBars`, `setStepUnits`, and untyped `addEventListener('tick', ...)`.
    - Adds `commitPattern(pattern: PatternSnapshot): void` where `PatternSnapshot = { measureLength: number; bars: number; stepUnits: Uint8Array; grids: readonly Uint8Array[] }`.
    - Retains `updateGrid(trackId: number, steps: Uint8Array): void` (single-track non-layout edit).
    - Adds `onTick(listener: (tick: TickDetail) => void): () => void` where `TickDetail = { beatIndex: number; currentBpm: number; activeTrackIds: number[] }` (decoded from `activeMask` in `MetronomeNode` on the main thread).
  - Worklet messages (`MetronomeNode` <-> `metronome-processor.ts`):
    - Main -> Worklet: `{ type: 'COMMIT_PATTERN', measureLength: number, bars: number, cells: number, data: Uint8Array }` (row 0 = `stepUnits[0..cells]`, rows 1..13 = `grids[0..cells]`, transferred via `[data.buffer]`), `{ type: 'UPDATE_GRID', trackId: number, steps: Uint8Array }`. Removes `SET_MEASURE_LENGTH`, `SET_BARS`, `SET_STEP_UNITS`.
    - Worklet -> Main: `{ type: 'TICK', beatIndex: number, currentBpm: number, activeMask: number }` (zero array allocation in audio thread).
    - Worklet removes `gridMirror`, `TRACK_COUNT`, and `PATTERN_STEPS`.
  - Rust FFI (`engine/src/ffi.rs`):
    - Removes `engine_set_measure_length`, `engine_set_bars`, `engine_set_step_units`.
    - Adds `engine_commit_pattern(ptr: *mut Engine, measure_length: u32, bars: u32, cells: usize, data_ptr: *const u8, data_len: usize) -> u32` (`1` committed/idempotent, `0` refused).
    - Retains `engine_update_grid(ptr: *mut Engine, sample_id: u32, steps_ptr: *const u8, length: usize)`.
    - Updates `engine_get_tick(ptr: *mut Engine, out_bpm: *mut f64) -> i32`: returns `-1` on no tick, or `((active_mask as i32) << 8) | (index & 0xFF)` (bits 0..7 = cell index `0..191`, bits 8..20 = 13-bit active-track mask).
- **Dependencies**: `ports & adapters` (`MetronomeNode` in prod; `FakeEngine` in `session.test.ts`; `MockMetronomeNode` in `app.test.ts`).

### 3. Session, Transport, Improv, Storage & `main.ts` (C3 + C5: `DEEP-10`..`DEEP-13`, `DEEP-17`..`DEEP-19`)

- **Purpose**: Single ownership of app state in `Session`, sole engine lifecycle ownership in `Transport`, unified Improv interface at `session.improv`, authoritative derived display/catalog reads for Screens, and explicit `bootApp` in `src/main.ts`.
- **Location**: `src/app/session.ts`, `src/app/transport.ts`, `src/app/improv.ts`, `src/app/library.ts`, `src/storage/database.ts`, `src/main.ts`, `src/ui/{header,stadium,editor,improv}.ts`.
- **Interfaces**:
  - **Deleted**: `src/app/stateManager.ts`, `PracticeLog` in `src/domain/preset.ts`, `logPracticeSession` / `getPracticeLogs` in `src/storage/database.ts`, and `Session`'s 5 Improv pass-throughs (`pressChord`, `stopChord`, `setTimbre`, `setPadVolume`, `loadSelectedTimbre`).
  - **`Session` constructor**: `new Session({ engine, database, prefs, dialogs, wasmUrl, workletUrl, assetBase })` (`database` defaults to `openDatabase()` only in `bootApp`, injected in tests). `Session` owns `preset`, `view` (default `'stadium'` on unknown stored mode per AD-030), `isPlaying`, `prefs`, and `database`.
  - **`Session` Screen read interface (C5)**:
    - `get displayBpm(): number` — authoritative live BPM: when playing, returns `lastTick.currentBpm` if present, otherwise `startBpmFor(preset)`; when stopped, returns `preset.bpm`. `lastTick` is cleared on Stop and preset/song load (L-060).
    - `catalog`: pre-encoded `{ value: string; label: string }` lists (`signaturePresets`, `genrePresets`, `songs`, `trainerPresets`, `factoryGrooves`, plus async `userPresets()` and `userGrooves()` returning `{ value, label, preset/groove }`) so `header.ts`, `stadium.ts`, and `editor.ts` never build or parse `factory:`/`song:`/`user:` strings.
    - `trainerFields` preserved verbatim for `Stadium` status display (L-045); `Session` emits `'trainer'` when Trainer fields/settings change so `Editor` updates `trainerDot` exclusively through its `Session` subscription.
  - **`Transport` (`src/app/transport.ts`)**:
    - Sole owner of `isAudioInit`, `startEngine` (with retry-on-failure), `initAudio`, `start()`, `stop()`, `setBpm(bpm)`, `restartPattern()`, `syncAudioSettings()`, `syncPlaybackSettings()`, `syncPattern()`, `sendTrack(trackId)`, `syncClickSound()`, `sampleRate()`, `visualDelayMs()`, and `onTick(listener)`.
    - Guards `isAudioInit` internally so `Session` never checks `transport.isAudioInit` or calls `engine.*` directly.
  - **`Improv` (`src/app/improv.ts`)**:
    - Exposed at `session.improv` for both reads (`soundingChord`, `selectedChord`, `timbre`, `padVolume`, `notice()`) and commands (`pressChord`, `stopChord`, `setTimbre`, `setPadVolume`, `loadSelectedTimbre`).
    - Owns `engine.padVolume(this.padVolume / 100)` directly (removes `sendPadVolume` bounce through `Transport`).
  - **`Editor` (`src/ui/editor.ts`)**:
    - Incremental updates on `mix` (toggles `aria-pressed` on mute/solo buttons and `.silenced` on existing `.track-label` / `.step-cell` nodes) and `playback` (toggles `sequencerDot`, resets position on Stop) without clearing `gridContainer.innerHTML`. Full `drawGrid()` runs only on `grid`, `preset`, `library` (and initial mount).
  - **`src/main.ts`**:
    - Exports `bootApp(deps?)` wiring `MetronomeNode`, `openDatabase()`, `browserPreferences`, `Session`, `keepAwake`, and the five `mount(session)` calls, and invokes `bootApp()` on browser load. Stays well below 150 lines.

### 4. Deep Rust `Sequencer` Module (C4: `DEEP-14`..`DEEP-16`)

- **Purpose**: Encapsulates `Clock`, `Pattern`, `Trainer`, playback flag, and block tick readout behind one timing seam.
- **Location**: `engine/src/sequencer/{mod,clock,pattern,trainer}.rs` + `engine/src/sequencer/tests.rs`.
- **Interfaces (`engine/src/sequencer/mod.rs`)**:
  - Re-exports: `TRACKS`, `STEPS_COUNT`, `TrainerSettings`, `StepType`, `Curve`, `Tick`, `StepEvent`, `PatternCommit`, `PatternError`, `Sequencer`.
  - Submodules `clock`, `pattern`, `trainer` remain private to `sequencer`. `Trainer` remains decoupled from `Clock` and `Engine` internally.
  - `Sequencer` methods: `new(sample_rate)`, `start()`, `stop()`, `is_playing() -> bool`, `bpm() -> f64`, `set_bpm(bpm) -> bool`, `commit_pattern(PatternCommit) -> Result<(), PatternError>`, `update_grid(track, steps) -> Result<(), PatternError>`, `restart_pattern()`, `set_trainer(TrainerSettings)`, `replace_trainer(TrainerSettings)`, `advance_block(frames, on_frame) -> bool`, `advance_frame() -> Option<StepEvent>`, `last_tick() -> Option<Tick>`.
  - `Pattern` collapses its five `pending*` fields into `pending: Option<PendingLayout>` stored inline (zero audio-thread allocations).
  - `Engine` (`engine/src/engine.rs`) shrinks to **4 private fields**: `sequencer: Sequencer`, `click: Click`, `drums: Drums`, `pad: Pad` (dropping `sample_rate`, `is_playing`, `current_sample_index`, `clock`, `pattern`, `trainer`, `last_tick_index`, `last_tick_bpm`).
  - Exact float operation order in `advance_frame` preserves all 6 golden audio fingerprints bit-for-bit.

### 5. Deep `Pad` `Slot` & `Voice` Modules (C6: `DEEP-20`..`DEEP-21`)

- **Purpose**: Private encapsulation of `Slot` and `Voice`, absorption of 4-line `dsp/filter.rs`, and separation of Pad tests for AI-navigability.
- **Location**: `engine/src/instruments/pad/{mod,slot,voice,mixes,tests}.rs`.
- **Interfaces**:
  - `Slot`: all fields private; exposes `OFF`, `is_free()`, `holds(notes, timbre)`, `order()`, `timbre()`, `start(...)`, `resume(order, fade_step)`, `fade_out()`, `begin_evict(evict_frames)`, `retarget(nearest_fn)`, `render_frame(bank, mix, file_rise) -> ((f32, f32), (f32, f32), (f32, f32))`.
  - `Voice`: all fields private; exposes `OFF`, `new(note, sample_rate, rng, file, bank)`, `set_next_file(file)`, `render(gain, bank, mix, file_rise) -> ((f32, f32), (f32, f32), (f32, f32))`.
  - `low_pass` moves privately into `pad/mod.rs`; `engine/src/dsp/filter.rs` is deleted and removed from `dsp/mod.rs`.
  - `#[cfg(test)] mod tests;` moves from inline `pad/mod.rs` to `engine/src/instruments/pad/tests.rs`.
  - Zero heap allocations on audio thread (AD-017).

### 6. Deep `Drums` & `Click` Instruments + Zero-Warning Crate (C7: `DEEP-22`..`DEEP-23`)

- **Purpose**: Eliminate impossible split-array drum states, internalize hi-hat choke, type `Click` mode with an enum, and remove crate-wide `#![allow(dead_code)]`.
- **Location**: `engine/src/instruments/drums.rs`, `engine/src/instruments/click.rs`, `engine/src/lib.rs`, `engine/src/engine.rs`.
- **Interfaces**:
  - `Drums`: replaces 9 parallel `[...; TRACKS]` arrays with `tracks: [DrumTrack; TRACKS]` where `DrumTrack` holds private `sample`, `bank`, `next_take`, `active: Option<ActiveVoice>`, `fading: Option<FadingVoice>`, `volume`. `Drums::trigger(track, step)` checks `if track == HI_HAT_TRACK { self.tracks[OPEN_HAT_TRACK].active = None; }` internally (preserving exact order: closed hat chokes open hat before or during the same step trigger). `HI_HAT_TRACK`, `OPEN_HAT_TRACK`, and `Drums::choke` become private to `drums.rs`.
  - `Click`: models synth and sample playback via `enum ClickMode { Synth { phase, freq, amp }, Sample { active, offset } }` plus `sample: Option<Sample>` and `accent: bool`. `set_mode(u32)` switches between `Synth` and `Sample` cleanly.
  - `engine/src/lib.rs`: removes `#![allow(dead_code)]`; all production files stay ≤ 400 lines and compile with 0 warnings under `cargo check --all-targets` and `cargo test`.
  - White-box tests in `ffi_tests.rs` and `engine.rs` migrate to observable interfaces, using minimal `#[cfg(test)]` inspection methods only where no practical audio observable exists.

---

## Data Models

### TypeScript Pattern & Engine Snapshot Types

```ts
// src/domain/pattern.ts
export interface Pattern {
  readonly timeSignature: string;
  readonly measureLength: number;
  readonly bars: 1 | 4;
  readonly beatCells?: readonly (readonly number[])[];
  readonly gridData: Readonly<Record<number, readonly number[]>>;
}

// src/app/ports.ts
export interface PatternSnapshot {
  readonly measureLength: number;
  readonly bars: number;
  readonly stepUnits: Uint8Array;
  readonly grids: readonly Uint8Array[];
}

export interface TickDetail {
  readonly beatIndex: number;
  readonly currentBpm: number;
  readonly activeTrackIds: number[];
}

export interface CatalogItem {
  readonly value: string;
  readonly label: string;
}
```

### Rust Sequencer Types

```rust
// engine/src/sequencer/mod.rs
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Tick {
    pub index: usize,
    pub bpm: f64,
    pub active_mask: u16,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct StepEvent {
    pub tick: Tick,
    pub velocities: [u8; TRACKS],
}

pub struct PatternCommit<'a> {
    pub measure_length: usize,
    pub bars: usize,
    pub step_units: &'a [u8],
    pub grids: [&'a [u8]; TRACKS],
}
```

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| -------------- | -------- | ----------- |
| Invalid `PatternCommit` across FFI (null ptr, bad length, bad units, bar > 48 cells) | `ffi.rs` / `Sequencer::commit_pattern` rejects before mutation and returns `0` / `Err` | Active playback continues untouched |
| `setTimeSignature` > 32 sixteenths | `changeTimeSignature` returns `{ status: 'too-long' }` before confirmation | Editor shows existing limit alert and restores displayed meter |
| Audio engine / worklet init failure | `Transport.startEngine` clears `enginePromise` on rejection | Improv shows `"Audio unavailable"`; next user gesture retries cleanly |
| Invalid or incomplete Speed Trainer form input | `Session` preserves raw `trainerFields` string values; `Engine` ignores invalid settings | Stadium status displays raw typed text (L-045) |
| Late visual tick outside current pattern length | `Session` checks `locateCell(preset, beatIndex)` and ignores `null` (L-021) | No crash or corrupt bar display |
| Unknown `localStorage` view mode | `Session` falls back to `'stadium'` (AD-030) | Opens Stadium screen |

---

## Risks & Concerns

| Concern | Location | Impact | Mitigation |
| ------- | -------- | ------ | ---------- |
| Float evaluation order in `Sequencer` / `Pad` / `Drums` / `Click` | `engine/src/sequencer/`, `engine/src/instruments/` | Reordering a single float op breaks bit-identical golden fingerprints | Keep exact expression order in `Trainer`, `Clock`, `Click`, `Drums`, `Pad`; run `golden_tests.rs` after every Rust task |
| Closed-hat + open-hat both active on same step when choking moves into `Drums::trigger` | `engine/src/instruments/drums.rs` (`HI_HAT_TRACK = 3`, `OPEN_HAT_TRACK = 4`) | Track 3 triggers before track 4 in `1..TRACKS`, so track 3 choking track 4 then track 4 triggering is IDENTICAL to `engine.rs` previously choking track 4 before the `1..TRACKS` loop! | Preserve `1..TRACKS` order and add explicit unit test in `drums.rs` verifying both closed-hat-only choke and simultaneous closed+open hat |
| `tests/layers.test.ts` checks `Engine` holds `trainer: Trainer` and `ui` files exist | `tests/layers.test.ts:258-279` | Fails once `Trainer` moves into `Sequencer` | Update `tests/layers.test.ts` in the Sequencer task to verify `Sequencer` holds `trainer: Trainer`, `Engine` holds zero timing/trainer fields, and `Trainer` stays decoupled |
| `tests/app.test.ts` (4,513 lines) mocks `MetronomeNode` and calls `import('../src/main')` | `tests/app.test.ts` | Mock must match new `EnginePort` (`commitPattern`, `onTick`) and `main.ts` auto-boot | Update `MockMetronomeNode` in `app.test.ts` to implement `commitPattern` + `onTick`; keep `main.ts` calling `bootApp()` on browser module load |
| `tests/wasm.test.ts` pins `kept_591f031.json` WASM exports | `tests/wasm.test.ts:6-12` | Fails when redundant FFI setters are removed | Replace the `591f031` fixture assertion with explicit assertions on the new WASM export list (`engine_commit_pattern` present, 3 old setters absent) |
| 400 production-line cap per `.rs` file | `tests/layers.test.ts:250` | Merging code into `sequencer/mod.rs`, `pattern.rs`, or `pad/` could exceed 400 prod lines | Keep `clock.rs`, `pattern.rs`, `trainer.rs`, `mod.rs` modular (~90–260 prod lines each) and move heavy tests to `sequencer/tests.rs` and `pad/tests.rs` |
| Removing `#![allow(dead_code)]` exposes test-only helpers | `engine/src/lib.rs:1` | Compiler warnings fail `CONTRIBUTING.md` 0-warning standard | Scope any test-only inspection accessors with `#[cfg(test)]` and verify `cargo check --all-targets` + `cargo test` with `-D warnings` |

---

## Tech Decisions

| Decision | Choice | Rationale |
| -------- | ------ | --------- |
| Pattern immutability | Pure value-returning functions in `src/domain/pattern.ts` + geometry kernel `src/domain/layout.ts` | Matches plain IndexedDB `Preset` objects, enables speculative `changeTimeSignature` before `dialogs.confirm`, eliminates mutation bugs |
| Tick bitmask transport | Pack `((active_mask as i32) << 8) | (index & 0xFF)` in `engine_get_tick` return value | Zero new FFI exports, zero extra WASM heap pointers/views, 10 spare bits in non-negative `i32` (`STEPS_COUNT <= 255`, `TRACKS <= 23`) |
| `activeTrackIds` decoding | Decode 13-bit mask in `MetronomeNode` on main thread | Keeps audio thread allocation-free while giving `Session`/`Stadium` readable track IDs |
| `Engine` struct shape | 4 fields (`sequencer`, `click`, `drums`, `pad`); `Sequencer` owns `Clock`, `Pattern`, pure `Trainer`, `playing`, `last_tick` | Strictly separates timing/ramping from instrument synthesis and mixing |
| Hi-hat choke order | Inside `Drums::trigger(HI_HAT_TRACK, _)` | Since `HI_HAT_TRACK (3) < OPEN_HAT_TRACK (4)`, triggering `1..TRACKS` matches prior behavior bit-for-bit while removing 3 kit symbols from `Engine` |
| `practice_logs` store | Keep store creation in `database.ts` `onupgradeneeded`; delete TS `PracticeLog` interface/methods | Zero production callers, zero IndexedDB migration risk |

> **Project-level decision:** Record `AD-033` in `.specs/STATE.md` during the final governance task covering the atomic FFI pattern seam, engine-owned tick bitmask, `Sequencer` ownership of `Clock`/`Pattern`/`Trainer`, `StateManager` removal, and deep Pattern domain module.
