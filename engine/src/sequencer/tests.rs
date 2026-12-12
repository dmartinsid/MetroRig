use super::*;

const SR: f32 = 44100.0;

fn units_of(beats: &[usize]) -> Vec<u8> {
    beats.iter().flat_map(|&cells| std::iter::repeat((48 / cells) as u8).take(cells)).collect()
}

fn beat_samples(bpm: f64) -> f64 {
    SR as f64 * 60.0 / bpm
}

fn commit_tracks(
    seq: &mut Sequencer,
    measure_length: usize,
    bars: usize,
    units: &[u8],
    overrides: &[(usize, &[u8])],
) -> Result<(), PatternError> {
    let mut owned = vec![vec![0u8; units.len()]; TRACKS];
    for &(track, steps) in overrides {
        owned[track] = steps.to_vec();
    }
    let grids: [&[u8]; TRACKS] = std::array::from_fn(|t| owned[t].as_slice());
    seq.commit_pattern(PatternCommit { measure_length, bars, step_units: units, grids })
}

fn collect_events(seq: &mut Sequencer, frames: usize, offset: usize) -> Vec<(usize, StepEvent)> {
    let mut events = Vec::new();
    for i in 0..frames {
        if let Some(ev) = seq.advance_frame() {
            events.push((offset + i, ev));
        }
    }
    events
}

fn assert_onsets(actual: &[usize], ideal: &[f64]) {
    assert_eq!(actual.len(), ideal.len(), "onsets {:?}, ideal {:?}", actual, ideal);
    for (&got, &want) in actual.iter().zip(ideal) {
        assert!((got as f64 - want).abs() <= 1.0, "onset {} is more than 1 sample from {}", got, want);
    }
}

#[test]
fn deep_09_idempotent_commit_preserves_tuplet_beat() {
    let beats = [6, 6, 4, 4];
    let units = units_of(&beats);
    let cells = units.len();
    let click = vec![1u8; cells];
    let kick = vec![2u8; cells];

    let mut steady = Sequencer::new(SR);
    steady.set_bpm(120.0);
    commit_tracks(&mut steady, 16, 1, &units, &[(0, &click)]).unwrap();
    steady.start();
    let baseline: Vec<(usize, usize)> = collect_events(&mut steady, 90_000, 0)
        .into_iter()
        .map(|(frame, ev)| (frame, ev.tick.index))
        .collect();

    // Re-commit the identical Tuplet layout at multiple mid-beat / mid-bar sample offsets,
    // adding track 1 hits in place without disturbing pulse or active beat position
    for split in [10_000, 17_000, 30_000, 50_000] {
        let mut seq = Sequencer::new(SR);
        seq.set_bpm(120.0);
        commit_tracks(&mut seq, 16, 1, &units, &[(0, &click)]).unwrap();
        seq.start();

        let before = collect_events(&mut seq, split, 0);
        commit_tracks(&mut seq, 16, 1, &units, &[(0, &click), (1, &kick)]).unwrap();
        let after = collect_events(&mut seq, 90_000 - split, split);

        let combined: Vec<(usize, usize)> = before
            .iter()
            .chain(&after)
            .map(|(frame, ev)| (*frame, ev.tick.index))
            .collect();
        assert_eq!(combined, baseline, "idempotent commit shifted timing at frame {split}");

        // Every event after the commit carries both track 0 and track 1 in its active_mask
        assert!(!after.is_empty());
        for (_, ev) in &after {
            assert_eq!(ev.tick.active_mask, (1 << 0) | (1 << 1));
            assert_eq!(ev.velocities[1], 2);
        }
    }
}

#[test]
fn deep_14_sequencer_drives_tuplets_and_trainer_without_engine() {
    // 1. Triplet onsets + 13-bit active-track bitmask directly on Sequencer (no Engine, no audio buffers)
    let beat = beat_samples(120.0);
    let mut seq = Sequencer::new(SR);
    seq.set_bpm(120.0);
    let triplet = units_of(&[4, 3, 4, 4]);
    let mut click = vec![0u8; 15];
    let mut snare = vec![0u8; 15];
    let mut ride = vec![0u8; 15];
    click[4..7].fill(2);
    snare[5] = 1;
    ride[6] = 3;
    commit_tracks(&mut seq, 16, 1, &triplet, &[(0, &click), (2, &snare), (12, &ride)]).unwrap();
    seq.start();

    let events = collect_events(&mut seq, (8.0 * beat) as usize + 10, 0);
    let triplet_hits: Vec<&(usize, StepEvent)> = events.iter().filter(|(_, ev)| (4..7).contains(&ev.tick.index)).collect();
    let frames: Vec<usize> = triplet_hits.iter().map(|(f, _)| *f).collect();
    let ideal: Vec<f64> = (0..2)
        .flat_map(|bar| (0..3).map(move |k| bar as f64 * 4.0 * beat + beat + k as f64 * beat / 3.0))
        .collect();
    assert_onsets(&frames, &ideal);
    // Bitmask reports exact sounding tracks per step (including track 12 = bit 12)
    assert_eq!(triplet_hits[0].1.tick.active_mask, 1 << 0);
    assert_eq!(triplet_hits[1].1.tick.active_mask, (1 << 0) | (1 << 2));
    assert_eq!(triplet_hits[2].1.tick.active_mask, (1 << 0) | (1 << 12));

    // 2. Deferred mid-beat re-lay keeps active beat sounding tracks until beat end, then promotes new grids
    let mut deferred = Sequencer::new(SR);
    deferred.set_bpm(120.0);
    let straight = units_of(&[4, 4, 4, 4]);
    let mut old_kick = vec![0u8; 16];
    old_kick[4..8].fill(1); // Beat 2 sounds kick (track 1)
    commit_tracks(&mut deferred, 16, 1, &straight, &[(1, &old_kick)]).unwrap();
    deferred.start();

    // Advance into beat 2 past cell 5 (mid-beat: cells 6 and 7 remain in beat 2)
    let _ = collect_events(&mut deferred, 30_000, 0);
    let mut new_snare = vec![0u8; 15];
    new_snare.fill(2); // New triplet layout moves hits to snare (track 2) only
    commit_tracks(&mut deferred, 16, 1, &triplet, &[(2, &new_snare)]).unwrap();

    let after = collect_events(&mut deferred, 65_000, 30_000);
    // Remaining cells of beat 2 (indices 6 and 7) MUST still report track 1 (old layout), not track 2
    assert_eq!((after[0].1.tick.index, after[0].1.tick.active_mask), (6, 1 << 1));
    assert_eq!((after[1].1.tick.index, after[1].1.tick.active_mask), (7, 1 << 1));
    // Beat 3 (index 7 in 15-cell layout) promotes the pending layout atomically: track 2 sounds
    assert_eq!((after[2].1.tick.index, after[2].1.tick.active_mask), (7, 1 << 2));

    // 3. Trainer counts each Tuplet bar once and ramps BPM without Engine
    let mut ramped = Sequencer::new(SR);
    let two_tuplet_bars = [units_of(&[3, 6, 4, 4]), units_of(&[3, 6, 4, 4])].concat();
    commit_tracks(&mut ramped, 16, 2, &two_tuplet_bars, &[]).unwrap();
    ramped.set_trainer(TrainerSettings::new(true, 120.0, 130.0, 5.0, StepType::Bars, 2.0, Curve::Stepped).unwrap());
    ramped.start();

    // 17 cells per bar: trigger 1 opens run, triggers 18 and 35 start bars 2 and 3 (ramp at 35)
    for trigger in 1..=34 {
        let ev = ramped.trigger_step();
        assert_eq!(ev.tick.bpm, 120.0, "trigger {trigger}");
    }
    assert_eq!(ramped.trigger_step().tick.bpm, 125.0);
    for trigger in 36..=68 {
        let ev = ramped.trigger_step();
        assert_eq!(ev.tick.bpm, 125.0, "trigger {trigger}");
    }
    assert_eq!(ramped.trigger_step().tick.bpm, 130.0);
}

#[test]
fn advance_block_resets_last_tick_when_stopped_or_silent() {
    let mut seq = Sequencer::new(SR);
    assert!(!seq.advance_block(128, |_, _| {}));
    assert_eq!(seq.last_tick(), None);

    seq.start();
    assert!(seq.advance_block(128, |_, _| {}));
    assert_eq!(seq.last_tick().map(|t| t.index), Some(0));

    // Next 128-frame block at 120 BPM has no step (step is 5512.5 frames)
    assert!(seq.advance_block(128, |_, _| {}));
    assert_eq!(seq.last_tick(), None);

    seq.stop();
    assert!(!seq.advance_block(128, |_, _| {}));
    assert_eq!(seq.last_tick(), None);
}
