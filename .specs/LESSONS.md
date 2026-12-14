# LESSONS - auto-maintained by scripts/lessons.py

> Machine-owned. Do NOT hand-edit. Changes are overwritten on the next `lessons.py` write.
> Canonical state lives in `.specs/lessons.json`. Edit lessons only via the script.
> promote_threshold=2 distinct features · window_days=45 · quarantine_threshold=2

## Confirmed (load these at Plan/Checks)

Corroborated across multiple features. Safe to apply as guidance.

### L-061 - Prove a rule fed by the page through a page test, not only on hand-built inputs
- signal: `weak_test` · recurrence: 2 feature(s) · scope: `ui` · harmful: 0
- features: stadium-tempo, deep-architecture
- evidence: src/ui/stadium.ts key target (C7) (ui) (+1 more)
- last seen: 2026-12-14T02:02:50Z

## Candidates (under observation - do NOT load as guidance yet)

Seen once or not yet corroborated. Tracked, not trusted.

### L-001 - When edits are deferred to a boundary, give context-replacing actions such as a preset load their own immediate path and test it from a running state.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/lib.rs` · harmful: 0
- features: precise-only
- evidence: TRAIN-17 (src/lib.rs)
- last seen: 2026-10-31T17:07:39Z

### L-002 - Return early from a stepper at its limit so a value that does not change never counts as an edit.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: interface-v2
- evidence: src/main.ts (src/main.ts)
- last seen: 2026-11-01T03:04:06Z

### L-003 - Redraw every view whose handlers captured the active state object after replacing that object.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: interface-v2
- evidence: src/main.ts (src/main.ts)
- last seen: 2026-11-01T03:04:06Z

### L-004 - When two views show one value, update both on every path that changes it.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: interface-v2
- evidence: src/main.ts (src/main.ts)
- last seen: 2026-11-01T03:04:06Z

### L-005 - Prove a persistence rule on each kind of state and each path that could clear it.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `src/index.test.ts` · harmful: 0
- features: interface-v2
- evidence: C67 (src/index.test.ts)
- last seen: 2026-11-01T03:04:06Z

### L-006 - Make a documentation proof name every subject its criterion lists.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `docs` · harmful: 0
- features: interface-v2
- evidence: C77 (docs)
- last seen: 2026-11-01T03:04:06Z

### L-007 - Copy a capture's colour rule into the criterion instead of paraphrasing it.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `specs` · harmful: 0
- features: interface-v2
- evidence: STAD-03 (specs)
- last seen: 2026-11-01T03:04:06Z

### L-008 - Send every entry point of an action through the same guard, and test each entry point.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: grooves-library
- evidence: GRV-01.11 (src/main.ts) (src/main.ts)
- last seen: 2026-11-01T16:19:20Z

### L-009 - Make a user intent idempotent across async initialisation, and test it with the initialisation held open.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: grooves-library
- evidence: GRV-01.5 (src/main.ts) (src/main.ts)
- last seen: 2026-11-01T16:19:20Z

### L-010 - Reach the state under test through a path that does not set the asserted value itself.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: grooves-library
- evidence: C42 (src/index.test.ts) (tests)
- last seen: 2026-11-01T16:19:20Z

### L-011 - Start a replace test from a state that differs in every field the replacement writes.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: grooves-library
- evidence: C40 (src/index.test.ts) (tests)
- last seen: 2026-11-01T16:19:20Z

### L-012 - Prove a rule over a group on every member of the group, not on its last one.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: grooves-library
- evidence: C54 (tests/kit.test.ts) (tests)
- last seen: 2026-11-01T16:19:20Z

### L-013 - Assert what an action must leave alone, not only what it must change.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: grooves-library
- evidence: C47 (src/index.test.ts) (tests)
- last seen: 2026-11-01T16:19:20Z

### L-014 - Hold a data-cleaning rule through the page path, not only through its function.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: grooves-library
- evidence: C62 (src/index.test.ts) (tests)
- last seen: 2026-11-01T16:19:20Z

### L-015 - Pin the full mapping from each id to its file, not one sample entry.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: grooves-library
- evidence: KIT-01.2 (tests/kit.test.ts) (tests)
- last seen: 2026-11-01T16:19:20Z

### L-016 - Record why a conditional fallback was taken, so the condition can be checked.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `specs` · harmful: 0
- features: grooves-library
- evidence: C12 (KIT-01.3) (specs)
- last seen: 2026-11-01T16:19:20Z

### L-017 - Check a line drawn in a gap against the strokes of the shapes beside it, which can cover the gap.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `src/index.css` · harmful: 0
- features: grooves-library
- evidence: C3 (src/index.css) (src/index.css)
- last seen: 2026-11-01T16:19:20Z

### L-018 - Reset view state at Play as well as at Stop when playback drives that view.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: song-bars
- evidence: BAR-01 AC 5 (src/main.ts) (src/main.ts)
- last seen: 2026-11-01T18:13:34Z

### L-019 - Check whether a value really changed before running a destructive path.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: song-bars
- evidence: BAR-05 AC 1 (src/main.ts) (src/main.ts)
- last seen: 2026-11-01T18:13:34Z

### L-020 - When a data model grows, walk every legacy migration with the new shape.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/state.ts` · harmful: 0
- features: song-bars
- evidence: normalizePreset (src/state.ts) (src/state.ts)
- last seen: 2026-11-01T18:13:34Z

### L-021 - Ignore a late event whose index no longer fits the current state.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: song-bars
- evidence: renderTick (src/main.ts) (src/main.ts)
- last seen: 2026-11-01T18:13:35Z

### L-022 - Read what a test actually forbids before calling two requirements a conflict.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/main.ts` · harmful: 0
- features: song-bars
- evidence: BAR-01 AC 4 (src/main.ts) (src/main.ts)
- last seen: 2026-11-01T18:13:35Z

### L-023 - Assert the stored values after a round trip, not only their count.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: song-bars
- evidence: C7 (src/index.test.ts) (tests)
- last seen: 2026-11-01T18:13:35Z

### L-024 - Pick test data where the two states compared really differ, and assert that first.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: song-bars
- evidence: C29 (src/index.test.ts) (tests)
- last seen: 2026-11-01T18:13:35Z

### L-025 - Trace a file's origin in git history before writing it down.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `specs` · harmful: 0
- features: song-bars
- evidence: KIT-01.3 (public/kit/LICENSE.md) (specs)
- last seen: 2026-11-01T18:13:35Z

### L-026 - When display order differs from id order, place rows by list position, and test the drawn rows rather than the data array.
- signal: `ac_gap` · recurrence: 1 feature(s) · harmful: 0
- features: house-kit
- evidence: C16
- last seen: 2026-11-01T22:10:54Z

### L-027 - Pin each measured level per recording; floors on one pair of recordings let the levels drift.
- signal: `weak_test` · recurrence: 1 feature(s) · harmful: 0
- features: house-kit
- evidence: C10
- last seen: 2026-11-01T22:10:54Z

### L-028 - A rule that says everything else stays the same needs a pin of the old value of every item, not a check on the changed fields.
- signal: `weak_test` · recurrence: 1 feature(s) · harmful: 0
- features: house-kit
- evidence: C24
- last seen: 2026-11-01T22:10:54Z

### L-029 - Mute and Solo tests press every control on every new track, not one control per track.
- signal: `weak_test` · recurrence: 1 feature(s) · harmful: 0
- features: house-kit
- evidence: C20
- last seen: 2026-11-01T22:10:54Z

### L-030 - Test a sample builder by running it on made-up sources and comparing each output to its exact mix, not by reading its constants.
- signal: `weak_test` · recurrence: 1 feature(s) · harmful: 0
- features: house-kit
- evidence: C37
- last seen: 2026-11-01T22:10:54Z

### L-031 - A rule worded for any track must name the Click, which has its own code path in the engine.
- signal: `ac_gap` · recurrence: 1 feature(s) · harmful: 0
- features: house-kit
- evidence: HK-07
- last seen: 2026-11-01T22:10:54Z

### L-032 - A level rule on the pad must be measured across all 168 chords, because a single chord hides the spread between sample files.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `src/pad.rs` · harmful: 0
- features: chord-pads
- evidence: PAD-20 (src/pad.rs)
- last seen: 2026-11-02T03:35:51Z

### L-033 - Hold a timed fade by reading engine state at both sides of its deadline, because a spectral meter window blurs it by 20 ms.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `src/pad.rs` · harmful: 0
- features: chord-pads
- evidence: C14 (src/pad.rs)
- last seen: 2026-11-02T03:35:51Z

### L-034 - Every guard that protects the audio thread from a bad load needs its own test, because removing it leaves the suite green.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/pad.rs` · harmful: 0
- features: chord-pads
- evidence: PAD-61 (src/pad.rs)
- last seen: 2026-11-02T03:35:51Z

### L-035 - Chain a commit to its gate with && in one command, because a pipe to grep or a later line commits a red tree.
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `git` · harmful: 0
- features: chord-pads
- evidence: 430d4c6 (git)
- last seen: 2026-11-02T03:35:51Z

### L-036 - Decode audio fixtures the way the app delivers them, so a test measures the level that ships
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `pad-tests` · harmful: 0
- features: pad-timbres
- evidence: verification.md C12, C20, C21, C22; src/pad.rs timbre_banks (pad-tests)
- last seen: 2026-11-02T20:28:55Z

### L-037 - Confirm a level test against the real signal path before trusting a green bound
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `pad-tests` · harmful: 0
- features: pad-timbres
- evidence: verification.md C21; TIM-19 (pad-tests)
- last seen: 2026-11-02T20:28:55Z

### L-038 - Test on-demand loading with a partly loaded bank, not only empty and full
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `pad-engine` · harmful: 0
- features: pad-timbres
- evidence: verification.md C32; src/pad.rs new_voice (pad-engine)
- last seen: 2026-11-02T20:28:55Z

### L-039 - Insert CSS rules between complete selectors, and walk the neighbouring screens that share a media block
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `css` · harmful: 0
- features: chord-library
- evidence: verification.md Grooves padding; src/index.css (css)
- last seen: 2026-11-02T21:30:40Z

### L-040 - State the lowest width a layout criterion covers, and measure it with a classic scrollbar
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `css` · harmful: 0
- features: chord-library
- evidence: verification.md 320 px; CHD-29 (css)
- last seen: 2026-11-02T21:30:40Z

### L-041 - Hold a rule over a whole set by an independent oracle, not by a few literal samples
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `chord-tests` · harmful: 0
- features: chord-library
- evidence: verification.md C4, C5 (chord-tests)
- last seen: 2026-11-02T21:30:40Z

### L-042 - Prove a rule that reads state from a state other than the default
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `chord-tests` · harmful: 0
- features: chord-library
- evidence: verification.md C19, C20 (chord-tests)
- last seen: 2026-11-02T21:30:40Z

### L-043 - Name each bank a file-listing test must cover, so a new file cannot slip past it
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `pad-tests` · harmful: 0
- features: chord-library
- evidence: verification.md C13; tests/padBank.test.ts tim_40 (pad-tests)
- last seen: 2026-11-02T21:30:40Z

### L-044 - Add a new requirement for a bound found after approval, and never edit the approved criterion
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `specs` · harmful: 0
- features: chord-library
- evidence: verification.md CHD-07 (specs)
- last seen: 2026-11-02T21:30:40Z

### L-045 - When a refactor changes where a screen reads a value, test the shown text against the old code with input typed oddly, not only with clean numbers
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `ui` · harmful: 0
- features: layered-architecture
- evidence: verification.md F1; src/ui/stadium.ts:134-141 (ui)
- last seen: 2026-11-05T00:56:28Z

### L-046 - Parse import trees with brace matching in a layer check, never with a regex that stops at the first closing brace
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `layers` · harmful: 0
- features: layered-architecture
- evidence: verification.md F2; tests/layers.test.ts:99 (layers)
- last seen: 2026-11-05T00:56:28Z

### L-047 - A rule that covers two stacks needs a failing example in each stack
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `layers` · harmful: 0
- features: layered-architecture
- evidence: verification.md F3; tests/layers.test.ts:319-339 (layers)
- last seen: 2026-11-05T00:56:28Z

### L-048 - A proof that tests are kept unchanged compares their assertions, not only their names and pass status
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `fixtures` · harmful: 0
- features: layered-architecture
- evidence: verification.md F4; tests/fixtures/tests_kept.py:52-84 (fixtures)
- last seen: 2026-11-05T00:56:28Z

### L-049 - A proof that a baseline test came first runs it on the baseline code, not only checks commit order
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `fixtures` · harmful: 0
- features: layered-architecture
- evidence: verification.md F5; tests/fixtures/golden_first.py:21-30 (fixtures)
- last seen: 2026-11-05T00:56:28Z

### L-050 - Assert every field a command sends to the engine, not a sample of them
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `app` · harmful: 0
- features: layered-architecture
- evidence: verification.md F6; tests/app/session.test.ts:176-190 (app) (+1 more)
- last seen: 2026-11-05T00:56:28Z

### L-051 - Prove a range mapping at both ends as well as one middle value
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `app` · harmful: 0
- features: layered-architecture
- evidence: verification.md F8; tests/app/session.test.ts:275-277 (app)
- last seen: 2026-11-05T00:56:28Z

### L-052 - A test that reads a CI workflow as text must also refuse what lets a step through: continue-on-error, if: guards and path filters.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `ci` · harmful: 0
- features: github-pages
- evidence: C12 (ci)
- last seen: 2026-11-09T02:32:16Z

### L-053 - A manual workflow_dispatch builds the branch it was started from; pin the checkout ref when the spec names a branch.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `ci` · harmful: 0
- features: github-pages
- evidence: C10 (ci)
- last seen: 2026-11-09T02:32:16Z

### L-054 - An HTTP proof that fixes a status code compares %{http_code}; curl -f also passes on a redirect.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `ci` · harmful: 0
- features: github-pages
- evidence: C8 (ci)
- last seen: 2026-11-09T02:32:16Z

### L-055 - When tests inject a value by hand, add a check that the composition root really passes it.
- signal: `ac_gap` · recurrence: 1 feature(s) · harmful: 0
- features: github-pages
- evidence: C17
- last seen: 2026-11-09T02:32:16Z

### L-056 - A criterion that says every X needs a test that walks every X, not just the default one.
- signal: `weak_test` · recurrence: 1 feature(s) · harmful: 0
- features: github-pages
- evidence: C5
- last seen: 2026-11-09T02:32:16Z

### L-057 - Run every test suite once in the CI image before relying on it: ubuntu-latest lacks tools the dev machine has, such as ffmpeg.
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `ci` · harmful: 0
- features: github-pages
- evidence: GHP-08 (ci)
- last seen: 2026-11-09T02:32:16Z

### L-058 - Test a rounding rule on a fraction both below and above one half
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `domain` · harmful: 0
- features: stadium-tempo
- evidence: tests/app/session.test.ts TMP-14 (C14) (domain)
- last seen: 2026-11-13T00:54:24Z

### L-059 - Test each event that clears a stored state without another call that clears it too
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `app` · harmful: 0
- features: stadium-tempo
- evidence: tests/app/session.test.ts TMP-15 (C15) (app)
- last seen: 2026-11-13T02:07:07Z

### L-060 - Clear cached engine readings at Stop and on a preset load
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `app` · harmful: 0
- features: stadium-tempo
- evidence: src/app/session.ts lastTick (C15) (app)
- last seen: 2026-11-13T02:07:07Z

### L-062 - Measure a width-ranged layout criterion at both edges of its range (the narrowest phone and the breakpoint), not at one typical width.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests/mobile` · harmful: 0
- features: mobile-app
- evidence: C4,C11,C43 (tests/mobile)
- last seen: 2026-11-14T21:34:49Z

### L-063 - Make a browser test helper navigate to the screen it needs instead of assuming which screen opens first.
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `tests/mobile` · harmful: 0
- features: mobile-app
- evidence: tests/mobile/phone.test.ts:21 (tests/mobile)
- last seen: 2026-11-14T21:34:49Z

### L-064 - Trigger every conditionally revealed UI state, such as an edit toast, before measuring all visible controls on a screen.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests/mobile` · harmful: 0
- features: portrait-desktop
- evidence: C5 (tests/mobile/phone.test.ts) (tests/mobile)
- last seen: 2026-11-18T03:25:07Z

### L-065 - Treat an empty optional layout array as absent before dividing or indexing by its length
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `domain` · harmful: 0
- features: deep-architecture
- evidence: src/domain/pattern.ts:312,330 (C1) (domain)
- last seen: 2026-12-14T02:02:49Z

### L-066 - Consult every live playback override before falling back to preset defaults when deriving displayed tempo
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `app` · harmful: 0
- features: deep-architecture
- evidence: src/app/session.ts:155-160,388-390 (C18) (app)
- last seen: 2026-12-14T02:02:49Z

### L-067 - Exercise every operation or component named in a multi-part criterion instead of proving a subset
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: deep-architecture
- evidence: tests/app/session.test.ts:1100-1139 (C3) (tests) (+1 more)
- last seen: 2026-12-14T02:02:50Z

### L-068 - Exercise interactive UI handlers against frozen state instead of testing render-only immutability
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `ui` · harmful: 0
- features: deep-architecture
- evidence: tests/app.test.ts:4534-4599 (C4) (ui)
- last seen: 2026-12-14T02:02:50Z

### L-069 - Pair behavioral tests with a structural assertion whenever a criterion forbids a file, export, attribute, or field visibility
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `layers` · harmful: 0
- features: deep-architecture
- evidence: tests/meter.test.ts:33-52 (C5) (layers) (+4 more)
- last seen: 2026-12-14T02:02:50Z

## Quarantined (failed when applied - ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
