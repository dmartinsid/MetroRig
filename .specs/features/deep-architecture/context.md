# Deep Architecture Context

**Gathered:** 2026-12-12
**Spec:** `.specs/features/deep-architecture/spec.md`
**Status:** Ready for design

---

## Feature Boundary

Deepen all seven architectural candidates identified in the 2026-12-12 MetroRig architecture review across TypeScript (`src/domain/`, `src/app/`, `src/audio/`, `src/ui/`, `src/storage/`, `src/main.ts`) and Rust (`engine/src/sequencer/`, `engine/src/instruments/`, `engine/src/dsp/`, `engine/src/engine.rs`, `engine/src/ffi.rs`) inside one phased feature (`deep-architecture`), plus `src/main.ts` boot hygiene, `AD-033` in `.specs/STATE.md`, and synchronized `GLOSSARY.md` / `CONTRIBUTING.md`. All user-visible behaviour stays intact except the intentional fix of the mid-beat `gridMirror` active-track highlight desync during deferred Tuplet re-lays.

---

## Implementation Decisions

Decisions captured through two rounds of grilling. User answered `"recomendacoes"` on both rounds (Round 1: Q1–Q7; Round 2: Q8–Q14).

### Feature Structure & Design Process (Q1, Q7)

- **Q1 (Single feature)**: Execute all seven candidates as one phased feature (`deep-architecture`) rather than splitting into separate features. User: `"recomendacoes"` (Option A).
- **Q7 (Design It Twice)**: Run the parallel Design It Twice process (3 sub-agents exploring radically different interfaces) for the three highest-leverage seams — Pattern module (C1), cross-stack Engine seam (C2), and Rust Sequencer (C4) — and design C3, C5, C6, and C7 directly in `design.md`. User: `"recomendacoes"` (Option A).

### Testing Strategy & Legacy Guards (Q2, Q8, Q12)

- **Q2 (Replace, don't layer)**: Migrate behavioral coverage onto the new deep module interfaces, keep golden audio tests bit-identical, update `tests/wasm.test.ts` for the new WASM export surface, and treat `tests/fixtures/tests_kept.py` as a historical artifact of the `591f031` migration rather than a live constraint. User: `"recomendacoes"` (Option A).
- **Q8 (Pre-AD-029 pattern helpers)**: Delete dead pre-AD-029 helpers (`barOfStep`, `stepInBar`, `barSteps`, `writeBar`, `applyFigure`, legacy numeric overload of `isSustainedStep`) and migrate domain tests to the deep Pattern interface while keeping `src/domain/layout.ts` present. User: `"recomendacoes"` (Option A).
- **Q12 (Rust test visibility & dead code)**: Keep internal fields of `Sequencer`, `Drums`, and `Click` private in production, remove crate-wide `#![allow(dead_code)]` from `engine/src/lib.rs`, and migrate Rust tests to observable interfaces (allowing minimal `#[cfg(test)]` read helpers only where no practical observable exists). User: `"recomendacoes"` (Option A).

### Cross-Stack Engine Seam & Tick Behaviour (Q3, Q9)

- **Q3 (Clean FFI surface)**: Remove redundant FFI setters (`engine_set_measure_length`, `engine_set_bars`, `engine_set_step_units`) replaced by an atomic pattern commit, retain `engine_update_grid` for single-track non-layout edits, and return the 13-bit active-track bitmask from the engine on tick. User: `"recomendacoes"` (Option A).
- **Q9 (Highlight accuracy during deferred Tuplet re-lay)**: Make audio-accurate active-track highlights during a pending Tuplet re-lay an explicit requirement with a dedicated test, replacing `metronome-processor.ts`'s `gridMirror`. User: `"recomendacoes"` (Option A).

### App, Storage, UI & Boot Seams (Q4, Q5, Q10, Q14)

- **Q4 (Delete StateManager & dead PracticeLog)**: Delete `src/app/stateManager.ts` and TypeScript `PracticeLog` / `logPracticeSession` / `getPracticeLogs`, while keeping IndexedDB `practice_logs` store creation in `onupgradeneeded` for schema compatibility. User: `"recomendacoes"` (Option A).
- **Q5 (Improv seam)**: Keep `session.improv` as the single read and command interface for Improv and remove the five pass-through methods on `Session`. User: `"recomendacoes"` (Option A).
- **Q10 (Incremental Editor updates)**: Rebuild the Editor step grid only on layout/step changes (`preset`, `grid`, `library`); update Mute/Solo and playback DOM state in place on `mix` and `playback` events. User: `"recomendacoes"` (Option A).
- **Q14 (`main.ts` boot hygiene)**: Export an explicit `bootApp` composition function in `src/main.ts` while preserving browser auto-boot and the ≤150-line cap. User: `"recomendacoes"` (Option A).

### Rust Sequencer, Pad, Drums & Governance (Q6, Q11, Q13)

- **Q6 (Trainer inside Sequencer)**: Place `Clock`, `Pattern`, and `Trainer` under the deep `Sequencer` module (keeping `Trainer` decoupled from `Clock` internally) and update `tests/layers.test.ts` to check `Sequencer` holds `trainer: Trainer` and `Engine` holds zero timing/trainer fields. User: `"recomendacoes"` (Option A).
- **Q11 (Pad & `dsp/filter.rs`)**: Absorb 4-line `engine/src/dsp/filter.rs` into `instruments/pad/`, delete `dsp/filter.rs`, encapsulate `Slot` and `Voice`, and move Pad tests to `engine/src/instruments/pad/tests.rs`. User: `"recomendacoes"` (Option A).
- **Q13 (`AD-033` & docs)**: Record `AD-033` in `.specs/STATE.md` and update `GLOSSARY.md` and `CONTRIBUTING.md` in sync with `tests/docs.test.ts` passing. User: `"recomendacoes"` (Option A).

### Agent's Discretion

- Concrete method names, parameter types, and internal helper layout inside each deepened module (with C1, C2, and C4 shaped via Design It Twice in Design).

### Declined / Undiscussed Gray Areas → Assumptions

None. All 14 frontier decisions were confirmed by the user across Round 1 and Round 2.

---

## Specific References

- Architecture review HTML report: `/tmp/architecture-review-20261212-181615.html`
- Domain vocabulary: `GLOSSARY.md`, `CONTRIBUTING.md`, `.specs/STATE.md` (AD-001 through AD-032)
- Layer guard: `tests/layers.test.ts`

---

## Deferred Ideas

None - discussion stayed within feature scope.
