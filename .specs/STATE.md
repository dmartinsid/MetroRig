# Project State

## Decisions

### AD-001
- **Decision**: Interface V2 departs from the Stitch captures wherever they draw a control with no behaviour: the header links, the `tune` and `settings` icons, and the "Meter" selector.
- **Reason**: Q5: "Removemos os quatro links e os dois ícones, ficando só o botão GO TO STADIUM MODE?" Q6: "Mantemos o seletor completo com seus 4 grupos no lugar do Meter?" The user answered "q5 recomendacao q6 recomendacao". A control with no action is worse than none, and a Meter-only selector would strand saved presets.
- **Trade-off**: The header is sparser than the capture.
- **Scope**: interface-v2, header
- **Date**: 2026-10-31
- **Status**: active (AD-001); its removal of the `Editor`, `Stadium` and `Grooves` links is superseded by AD-007

### AD-002
- **Decision**: MetroRig's screens show only real values. Invented telemetry and decorative codes from the captures are removed or replaced by what the app knows.
- **Reason**: Q4: "O rodapé mostra apenas dados reais ... sem versão nem CPU?" Q8: "Removemos SYNC, usamos o nome real do preset em PAT ...?" Q16: "Removemos os dois e mantemos o título TEMPO BUS?" Q17: "Mostramos o tamanho do compasso sobre o limite do motor, como STEPS: 16/32?" The user answered "q4 recomendacao", "q8 ... recomendacoes" and "Recomendacoes". Invented data breaks trust in a product that sells precision.
- **Trade-off**: The status areas read less like hardware than the captures.
- **Scope**: every MetroRig screen
- **Date**: 2026-10-31
- **Status**: active (AD-002); `song-bars` changes `STEPS` to the pattern's total over 128, user: "recomendacoes"

### AD-003
- **Decision**: The sequencer keeps its beat spacer and sustain state, which the Editor capture does not draw.
- **Reason**: Q14: "Mantemos os dois como diferenças aprovadas em relação à tela?" The user answered "Recomendacoes". Long bars become hard to read without the spacer, and sustain is part of how figures read.
- **Trade-off**: The grid is not pixel-identical to the capture.
- **Scope**: interface-v2, sequencer
- **Date**: 2026-10-31
- **Status**: active (AD-003)

### AD-004
- **Decision**: The groove library shows names without a BPM.
- **Reason**: Q10: "Mostramos os nomes sem BPM e adicionamos o Metalcore Breakdown à biblioteca?" The user answered "Recomendacoes". Applying a groove changes the pattern, not the tempo.
- **Trade-off**: The label differs from the capture's sample.
- **Scope**: interface-v2, groove library
- **Date**: 2026-10-31
- **Status**: active (AD-004); AD-010 makes the exception for songs

### AD-005
- **Decision**: Where the two captures disagree, the Editor capture's header wins: `PRO` in capitals and two separate selectors. The toggle uses the PRD and Stadium wording.
- **Reason**: Q5 settled the toggle text as `GO TO STADIUM MODE`, answered "q5 recomendacao". The header pattern was presented in round 2 as a stated default, and the user answered "Recomendacoes". One header must serve both modes.
- **Trade-off**: Each capture loses one detail to the other.
- **Scope**: interface-v2, header
- **Date**: 2026-10-31
- **Status**: active (AD-005)

### AD-006
- **Decision**: A solo dims every silenced row, although `editor.png` draws a lit `S` beside undimmed rows.
- **Reason**: Q15: "A trilha silenciada fica esmaecida na grade, e seu orb não reage." The user answered "Recomendacoes". The capture's `S` is sample state, and the rule the user approved wins.
- **Trade-off**: The Editor picture is taken with no solo, so it shows no lit `S`.
- **Scope**: interface-v2, Mute and Solo
- **Date**: 2026-10-31
- **Status**: active (AD-006)

### AD-007
- **Decision**: The header carries working `Editor`, `Stadium` and `Grooves` links, and the `GO TO STADIUM MODE` toggle is removed. `Presets` stays out.
- **Reason**: Q2: "Os links `Editor`, `Stadium` e `Grooves` entram no header, como na captura, e o botão `GO TO STADIUM MODE` sai?" The user answered "q2 recomendacao". The links now have an action, and the toggle's label has no meaning with three screens.
- **Trade-off**: The captures draw a pill the product no longer has.
- **Scope**: grooves-library, header
- **Date**: 2026-11-01
- **Status**: active (AD-007); chord-pads adds `Improv` as a fourth link

### AD-008
- **Decision**: The Editor grid and the Mute/Solo cards always show all 11 tracks, with lower rows, where `editor.png` draws 4.
- **Reason**: Q14: "A grade e os cards de Mute/Solo mostram sempre as 9 trilhas, com linhas mais baixas?" The user answered "q14 recomendacao", and Q10 raised the count to 11: "coloca o china e sino sim". A collapsed grid would hide parts of a loaded song.
- **Trade-off**: The Editor is taller and denser than the capture.
- **Scope**: grooves-library, Editor
- **Date**: 2026-11-01
- **Status**: active (AD-008); AD-012 raises the count to 13

### AD-009
- **Decision**: The Stadium keeps 4 rings and 4 orbs, grouped as `CLICK`, `KICK`, `SNARE/TOMS` and `CYMBALS`, where `stadium.png` labels them `CLICK`, `KICK`, `SNARE` and `HI-HAT`.
- **Reason**: Q15: "O relógio mantém 4 anéis, agrupando as peças em `CLICK`, `KICK`, `SNARE/TOMS` e `CYMBALS`, e os orbs seguem o mesmo agrupamento?" The user answered "q15 recomendacao, pode ser os grupos senao nao vai caber".
- **Trade-off**: The clock shows less detail than the Editor.
- **Scope**: grooves-library, Stadium
- **Date**: 2026-11-01
- **Status**: active (AD-009)

### AD-010
- **Decision**: A song carries its tempo. Loading one replaces BPM, time signature and drum tracks, and the Grooves screen shows the BPM. The `Groove Library` dropdown keeps AD-004.
- **Reason**: Q9: "Carregar uma música troca o BPM, o compasso e as trilhas de bateria, desliga o Trainer e mostra o BPM na tela?" The user answered "q9 recomendacao". The tempo is part of the song.
- **Trade-off**: Songs and library grooves apply differently.
- **Scope**: grooves-library, songs
- **Date**: 2026-11-01
- **Status**: active (AD-010)

### AD-011
- **Decision**: `measureLength` always means the steps of one bar. A pattern is `bars` × `measureLength`, `bars` is 1 when absent, and `gridData` holds the whole pattern.
- **Reason**: Beats, the clock, figures, the Trainer and the time signature all reason about one bar. A `measureLength` of 64 would make each of them learn the difference.
- **Trade-off**: Code that walks a whole pattern must use `patternLength`, not `measureLength`.
- **Scope**: every pattern, engine included
- **Date**: 2026-11-01
- **Status**: superseded by AD-029

### AD-012
- **Decision**: MetroRig has 13 tracks. `Mid Tom` (id 11) and `Low Tom` (id 12) sit between `High Tom` and `Floor Tom` in the grid, and join `SNARE/TOMS` in the Stadium. Existing ids do not change.
- **Reason**: Q3: "Ficamos com a A, deixando a B para uma feature separada?" The user answered "vamos pra 13 trilhas", choosing option B over the recommendation. Q9, on the order and the Stadium group, was answered "recomendacoes".
- **Trade-off**: The Editor is taller still. Grid order no longer follows id order.
- **Scope**: house-kit, every track list. Supersedes the count of 11 in AD-008; AD-009 keeps its 4 groups
- **Date**: 2026-11-01
- **Status**: active (AD-012)

### AD-013
- **Decision**: The House Kit ships without written terms. `public/kit/LICENSE.md` records the kit, its author's channel and the release for general use as the user reported it from the video.
- **Reason**: Q1: "Podemos usar o kit e registrar `Unconfirmed: no terms on record`...?" The user answered "vamos usar, no video o rapaz liberou pra uso geral, agradecer a ele e ao canal dele pelo sons." The zip and the product pages state no terms, and the video's transcript could not be read.
- **Trade-off**: The written record rests on the user's account of the video. It departs from Q19 of grooves-library, which refused SM Drums for having no written terms.
- **Scope**: house-kit, kit license
- **Date**: 2026-11-01
- **Status**: active (AD-013)

### AD-014
- **Decision**: All drum samples together may take up to 20 MB, up from 10 MB.
- **Reason**: Q6: "Ficamos com a A?" (20 MB, keeping 3 takes). The user answered "recomendacoes". Four toms at 3 dynamics × 3 takes need about 16.6 MB in all.
- **Trade-off**: The first load takes longer, and fetches 54 new files.
- **Scope**: house-kit, kit size
- **Date**: 2026-11-01
- **Status**: active (AD-014)

### AD-015
- **Decision**: Kick mixes `Blend`, `Close` above 2 kHz and `Room` at half level. Snare mixes `Blend`, lined-up `Close` and `Room` at half level. One gain per piece keeps its loudest take at full scale, and Kick's trim is 0.85. Toms stay on `Blend` alone.
- **Reason**: The user asked for more impact, as a trigger would give. Doubling a sample only raises its level, so different sources are summed. User: "Vamos somar os sons diferentes, acho que vai ser uma boa. gere sim", then, after comparing, "Pode deixar assim, pode abrir a PR". Kick's `Close` is nearly its `Blend` (correlation 0.97 to 0.99), so only its highs add anything.
- **Trade-off**: Kick and Snare no longer keep their recorded levels, and hits leave less headroom: the output only clamps.
- **Scope**: house-kit, Kick and Snare samples. Narrows Q5, which chose `Blend` alone
- **Date**: 2026-11-01
- **Status**: active (AD-015)

### AD-016
- **Decision**: One answer from the user closes HK-24 for all 6 pieces, in place of one answer per piece.
- **Reason**: A PR review flagged the single answer, and the user, told so, answered: "os sons estao otimos, aprovado."
- **Trade-off**: `verification.md` holds no separate judgement of each piece.
- **Scope**: house-kit, HK-24
- **Date**: 2026-11-01
- **Status**: active (AD-016)

### AD-017
- **Decision**: Sustained instruments run in their own Rust module, mixed into `fill_buffers` after the drums, playing or stopped. The Pad owns its voices, fades and effects, and uses fixed arrays.
- **Reason**: The user asked for the pad "no nosso motor". Rules on the audio thread stay in reach of `cargo test`, and a shared output keeps one clamp.
- **Trade-off**: The WASM binary grows, and every sound change needs `npm run build:wasm`.
- **Scope**: chord-pads, engine
- **Date**: 2026-11-01
- **Status**: active (AD-017)

### AD-018
- **Decision**: Notes are named by chord degree, and a double accidental becomes its natural note. `Ebm` reads `Eb Gb Bb`, and `Ebdim` reads `Eb Gb A`.
- **Reason**: Stated as a default with the spec, and the user answered "Aprovado". Musicians read degrees, and `Bbb` helps nobody improvising.
- **Trade-off**: A few spellings differ from strict theory.
- **Scope**: chord names on every screen
- **Date**: 2026-11-01
- **Status**: active (AD-018)

### AD-019
- **Decision**: `public/pads/` may take up to 12 MB, and Choir is the first sound of `Improv`. This supersedes PAD-22's 10 MB and New Age as the only bank.
- **Reason**: Q22: "subimos o limite de `public/pads/` para 12 MB, mantendo os cinco timbres?" Q23: "o Choir, seu favorito, passa a ser o som padrão...?" The user answered "q22 recomendacao q23 recomendacao".
- **Trade-off**: More files in the repository, though each downloads only when chosen.
- **Scope**: pad-timbres, supersedes PAD-22 and the first load of PAD-46
- **Date**: 2026-11-02
- **Status**: active (AD-019)

### AD-020
- **Decision**: A pad slot holds a chord and a timbre, so the same chord in another timbre is another chord to the engine. Notes a timbre adds, such as a bass, are data in `src/chords.ts`.
- **Reason**: Every fade and limit of AD-017 then applies to a change of timbre with no new code.
- **Trade-off**: A timbre change uses a second slot during its crossfade.
- **Scope**: pad-timbres, engine
- **Date**: 2026-11-02
- **Status**: active (AD-020)

### AD-021
- **Decision**: The pad's output takes a fixed gain of 2.0, 6 dB, on every timbre, and the default volume may peak at -6 dBFS. The slider stays at 70 by default. This supersedes PAD-27's and TIM-20's -12 dBFS.
- **Reason**: After hearing the leveled timbres, the user answered: "Sim, so o volume que to achando baixo comparado ao da bateria, se poderiamos aumentar mais eles todos". The pad held at about -31 dBFS RMS against drums that reach full scale, and the slider has only 3 dB above 70.
- **Trade-off**: The output only clamps (AD-015), so a pad under a full-scale drum hit reaches the clamp more often.
- **Scope**: pad-timbres, supersedes PAD-27 of chord-pads and the bound of TIM-20
- **Date**: 2026-11-02
- **Status**: superseded by AD-022

### AD-022
- **Decision**: The pad's output takes a fixed gain of 8 dB on every timbre, and the default volume may peak at -4 dBFS. This supersedes the 6 dB and -6 dBFS of AD-021.
- **Reason**: After hearing 6 dB, the user answered: "Melhorou, mas acho que da pra aumentar uns 2 db ainda".
- **Trade-off**: As AD-021: the output only clamps (AD-015), so a pad under a full-scale drum hit reaches the clamp more often.
- **Scope**: pad-timbres, supersedes PAD-27 of chord-pads and the bound of TIM-20
- **Date**: 2026-11-02
- **Status**: active (AD-022)

### AD-023
- **Decision**: A chord is chosen by one row of roots and types grouped by family, and a click on either plays. This supersedes PAD-31's grid, PAD-41's sideways scroll, and "Any chord is one click away from any other": a chord that changes both root and type takes two clicks.
- **Reason**: The question: "Como deve ser a escolha do acorde? Com 34 tipos, a grade atual viraria uma tabela de 408 botões." The user chose "Tônica + tipo", over tabs of grids and one long grid.
- **Trade-off**: Moving to a chord that shares neither root nor type passes through a chord on the way.
- **Scope**: chord-library, the `Improv` screen
- **Date**: 2026-11-02
- **Status**: active (AD-023)

### AD-024
- **Decision**: Measured past the reverb, note 71 may sit 7 cents from equal temperament, where CHD-07 allows 5. CHD-37 records it, and CHD-07 keeps its approved text.
- **Reason**: The note leaves the voice within 1 cent, and the reverb's combs lean the reading on its harmonics, to -6.0 cents in Analog. TIM-10 keeps that reverb. The user was told before answering at T7, and answered "aprovado". That word names no bound, so the record cites the message that preceded it.
- **Trade-off**: One note carries a wider bound on one measure.
- **Scope**: chord-library, CHD-07 and CHD-37
- **Date**: 2026-11-02
- **Status**: active (AD-024)

### AD-025
- **Decision**: A timbre's files reach its notes only when its load ends: the app brackets each load with `padLoadBegin` and `padLoadEnd`, and until the end every note reads only the files it had before. After that, every note reads the nearest file that loaded, at any distance. This replaces the per-file use of PAD-49 and TIM-30, and Orchestra's 2-semitone reach.
- **Reason**: The review of PR #13 found two problems. First, a chord played mid-load read one file pitched across the chord, or Orchestra strings on some notes and the synth on the others, against TIM-30 to TIM-32. Second, an Orchestra note whose own file failed never read the nearest one, against PAD-50.
- **Trade-off**: A held chord waits for the whole timbre, about 3.6 MB for Orchestra, before any sample fades in. With every Orchestra file failed, its bass notes are silent and the Analog synth holds the chord, as PAD-52 says.
- **Scope**: chord-pads, pad-timbres; `src/pad.rs`, the worklet and `loadTimbre`
- **Heard**: the user, in the running app at 68b439d, on 2026-11-03: "escutei e pra mim esta ok". No independent Verifier judged this fix
- **Date**: 2026-11-03
- **Status**: active (AD-025)

### AD-026
- **Decision**: A held note that gets a nearer file while it already reads one crosses from the old file to the new one over 1.5 s on equal-power curves, both read at once. The note's level stays the same, and Orchestra's stand-in synth stays out. A file that arrives during a crossing waits until it ends. This replaces the swap of `chord-pads`, where the old file left in 20 ms and the new one rose over 1.5 s.
- **Reason**: The re-review of PR #13 at d25874f found that a retry under TIM-35, succeeding while a chord was held across screens (PAD-26), dipped the note's files to nothing for 1.5 s and brought the Analog synth into Orchestra, against TIM-13. `tim_35_retry_while_held_keeps_the_sound` measured -7 dB at 25 ms after the retry before the fix.
- **Trade-off**: For 1.5 s a crossing voice reads two files, which doubles its sample reads. The fields are fixed, so the audio thread still allocates nothing (AD-017).
- **Scope**: chord-pads, pad-timbres; `src/pad.rs`
- **Heard**: not yet heard in the running app
- **Date**: 2026-11-03
- **Status**: active (AD-026)

### AD-027
- **Decision**: In the Orchestra bank, the cello of key 47, the violas and the violins sit at the low cello's level, so every note of the chord stands as loud as each bass note. The whole bank sits 3.6 dB lower (`FULL_SCALE_RMS` at -25.6 dB), so Orchestra keeps New Age's loudness. This replaces the approved demo's balance above key 43, which put cello and violin 5 dB under the low cello and the violas 12 dB under it.
- **Reason**: The user, in the running app on 2026-11-03: "No modo orchestra o grave ta em um volume bom, mas o resto ta baixo, tipo maior pra menor nao ta claro". The 3rd and 5th of most chords fall on the viola files, which measured -29 dB RMS against the low cello's -16.6 dB.
- **Trade-off**: The bass is 3.6 dB quieter in absolute terms, but it keeps its level against each chord note. Louder files compress worse, and the lower reference keeps `public/pads/` at 11.83 MB, under TIM-36.
- **Scope**: pad-timbres; `scripts/build_orchestra_bank.py`, `public/pads/orchestra/`
- **Heard**: not yet heard in the running app
- **Date**: 2026-11-03
- **Status**: active (AD-027)

### AD-028
- **Decision**: MetroRig's code sits in two layer stacks, and each layer depends only on the layers below it. In `src/`: `domain` imports nothing from `src/`; `data`, `storage` and `audio` import only `domain`; `app` imports `domain`, `data`, `storage` and `audio`; `ui` imports `app` and `domain`; only `src/main.ts` imports `ui`. In `engine/src/`: `dsp` and `sequencer` use no other crate module, `instruments` uses `dsp`, `engine` uses `sequencer`, `instruments` and `dsp`, and `ffi` uses `engine` and holds every `extern "C"` function and every `unsafe` block outside tests. Every rule a user sees runs in `app` or `domain`; `ui` renders Session state. `tests/layers.test.ts` enforces the rule and fails naming the file and the import.
- **Reason**: The architecture review of 2026-11-03, candidates 1, 2 and 3, chosen by the user: "Vamos mandar bala no 1, 2 e 3". The engine sat in two files of 3053 and 2393 lines, and `src/main.ts` mixed four screens with start-up, storage and app rules, so each change meant reading unrelated code and app rules were testable only through the DOM.
- **Trade-off**: More files, and a screen reaches another screen's state only through Session changes. The engine stays one crate, so the rule is checked by a test rather than by the compiler.
- **Scope**: layered-architecture; `src/`, `engine/src/`, `tests/layers.test.ts`
- **Date**: 2026-11-04
- **Status**: active (AD-028)

### AD-029
- **Decision**: A bar is a list of beats, and in /4 each beat holds 4, 3 or 6 cells: straight, triplet or sextuplet. `measureLength` stays the straight sixteenths of one bar, the signature's length. The optional `beatCells` holds each bar's cells per beat, and `gridData` holds every bar's cells in order. With no `beatCells` every beat is straight, and a pattern is `bars` × `measureLength` cells, as AD-011 had it. The engine plays each cell for its length in twelfths of a sixteenth: 12, 16 or 8.
- **Reason**: Q20: "Layout por compasso e passos de duração variável no motor, com um AD-029 substituindo o AD-011". The user answered "Recomendacoes". Tuplets belong to one beat of one bar (Q1), so bars of one pattern differ in cells. A straight cell's factor of exactly 1.0 keeps every existing pattern's output sample for sample.
- **Trade-off**: Code that walks a pattern asks `src/domain/layout.ts` for a bar's cells, never `bar × measureLength`.
- **Scope**: tuplets; every pattern, engine included. Supersedes AD-011
- **Date**: 2026-11-13
- **Status**: active (AD-029)

### AD-030
- **Decision**: `Stadium` is the first screen: the screen links read `Stadium`, `Editor`, `Grooves`, `Improv` in the header and in the phone tab bar, and a first visit with no saved screen opens on Stadium. On phones the Stadium Play button sits fixed above the tab bar.
- **Reason**: Mid-build of mobile-app, user: "Acho que o botao stadium pode ser o primeiro no mobile e tb no desktop. Podemos colocar o start em cima ou em lugar mais facil nessa tela". Asked "ele também vira a tela que abre na primeira visita?", user chose "Sim, abre no Stadium (Recommended)"; asked where the Stadium Play goes, user chose "Fixo embaixo no celular (Recommended)".
- **Trade-off**: The desktop header changes order, which mobile-app had otherwise left alone; a returning user still opens on the last saved screen.
- **Scope**: mobile-app; header links, tab bar, first visit, Stadium Play on phones. Amends AD-007's link order
- **Date**: 2026-11-14
- **Status**: active (AD-030)

### AD-031
- **Decision**: On phones the Stadium screen shows its controls first (routine, timer, tempo with − and +, Trainer status, orbs) and the beat clock below them. The clock takes the height left above the Play button, so on a 390 × 844 phone or larger the whole screen fits with no scroll; on a shorter phone the clock keeps a usable size and is reached by scrolling.
- **Reason**: After mobile-app closed, user: "Acho que no modo stadium no mobile o tempo e controles tem que ser mostrado em cima e o circulo pode ir pra baixo, se der pra colocar tudo no mesmo espaco melhor, mas se nao der vamos alterar pra essa forma". Measured: header 114 px, controls about 490 px and clock about 390 px against 606 px free on 390 × 844 and 402 px on 360 × 640, so the fit holds only on taller phones.
- **Trade-off**: The clock is smaller on phones than the full width it had, and the controls are tighter.
- **Scope**: mobile-app; Stadium screen at 767 px and narrower
- **Date**: 2026-11-14
- **Status**: active (AD-031)

### AD-032
- **Decision**: The phone layout of `mobile-app` applies when the window is 767 px wide or narrower, or has an aspect ratio of 3:4 or narrower (`@media (max-width: 767px), (max-aspect-ratio: 3/4)`). On 9:16 and portrait windows up to 3:4 at 768 px and wider, the four screens use the full-width phone layout: bottom tab bar, compact two-row header, Stadium controls on top with a square beat clock below and Play fixed above the tab bar, Editor in one column with its fixed transport bar, sticky track names and one-row figure palette, and 44 px touch targets (32 px step cells). Windows 768 px and wider that are wider than 3:4 keep the desktop layout.
- **Reason**: Q1: "Sim, usamos a opção A (`max-width: 767px` ou `max-aspect-ratio: 3/4`)?" Q2: "Sim, seguimos com a opção A (layout mobile ocupando a largura da janela 9:16)?" Q3: "Sim, aplicamos a experiência completa do mobile (opção A)?" The user answered "recomendacoes". A 1080 × 1920 desktop window opened with browser bars sits around 1080 × 1800 (9.6:16), which `max-aspect-ratio: 3/4` covers while leaving landscape and near-square desktop windows untouched.
- **Trade-off**: A tall, narrow desktop window up to 3:4 gets the bottom tab bar and single-column layout instead of the two-column desktop view.
- **Scope**: portrait-desktop, mobile-app; `src/ui/index.css`. Amends the 768 px boundary of MOB-04 to MOB-06, MOB-11 to MOB-13, MOB-23, MOB-27, MOB-40 and MOB-43 to MOB-49
- **Date**: 2026-11-17
- **Status**: active (AD-032)

### AD-033
- **Decision**: Deepen MetroRig's seven internal seams while keeping the AD-028 layer stacks. In `src/domain/`, `src/domain/pattern.ts` is the sole pure immutable Pattern module for meter changes, cell edits, figure stamping, groove transforms and normalization over the `src/domain/layout.ts` geometry kernel. Across the audio seam, `EnginePort`, `MetronomeNode`, `src/audio/metronome-processor.ts` and `engine/src/ffi.rs` commit measure length, bars, step units and all 13 track grids atomically via `engine_commit_pattern` (retiring `engine_set_measure_length`, `engine_set_bars` and `engine_set_step_units`), while `engine_get_tick` bit-packs the engine-computed 13-bit active-track mask alongside the cell index so the AudioWorklet holds no `gridMirror`. In `src/app/`, `StateManager` and TypeScript `PracticeLog` methods are deleted (keeping IndexedDB `practice_logs` store creation on upgrade), `Session` receives `Database` directly and exposes authoritative `displayBpm` and pre-encoded `catalog` reads, `Transport` exclusively owns engine lifecycle and init guards, `session.improv` owns Improv reads and commands, and `src/main.ts` exports `bootApp`. In `engine/src/`, `Sequencer` owns `Clock`, `Pattern` (with `Option<PendingLayout>`) and pure `Trainer` so `Engine` holds only four private fields (`sequencer`, `click`, `drums`, `pad`), `Pad` encapsulates `Slot`/`Voice` privately and absorbs `low_pass` (deleting `engine/src/dsp/filter.rs`), `Drums` uses per-track structs with internal hi-hat choking, `Click` models synth vs sample modes with an explicit enum, and crate-wide `#![allow(dead_code)]` is removed.
- **Reason**: The 2026-12-12 architecture review (Candidates 1–7) and grilling Rounds 1 and 2 (Q1–Q14), where the user answered `"recomendacoes"` and approved execution (`"aprovado"`). Pattern invariants leaked across five modules, the 16-message layout handshake caused a live `gridMirror` highlight desync during deferred Tuplet re-lays, `StateManager` had zero production callers, and wide mutable internals hid ordering traps.
- **Trade-off**: Callers pack and commit a full pattern snapshot on layout changes instead of calling split setters, and Rust tests inspect private engine/instrument state only through `#[cfg(test)]` helpers where no audio observable exists.
- **Scope**: deep-architecture; `src/domain/`, `src/app/`, `src/audio/`, `src/ui/`, `src/main.ts`, `engine/src/`, `tests/`
- **Date**: 2026-12-12
- **Status**: active (AD-033)
