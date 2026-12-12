use crate::dsp::sample::trim_onset;
use crate::instruments::click::Click;
use crate::instruments::drums::{Drums, DYNAMICS, TAKES};
use crate::instruments::pad::Pad;
use crate::sequencer::Sequencer;
pub use crate::sequencer::{Curve, PatternCommit, PatternError, STEPS_COUNT, StepType, TRACKS, Tick, TrainerSettings};

// The pattern and the kit count the same tracks, though neither layer may name the other
const _: () = assert!(crate::sequencer::TRACKS == crate::instruments::drums::TRACKS);

pub struct Engine {
    sequencer: Sequencer,
    click: Click,
    drums: Drums,
    pad: Pad,
}

impl Engine {
    pub fn new(sample_rate: f32) -> Self {
        Engine {
            sequencer: Sequencer::new(sample_rate),
            click: Click::new(sample_rate),
            drums: Drums::new(sample_rate),
            pad: Pad::new(sample_rate),
        }
    }

    pub fn start(&mut self) {
        self.drums.reset();
        self.click.reset();
        self.sequencer.start();
    }

    pub fn stop(&mut self) {
        self.sequencer.stop();
        self.drums.stop();
    }

    pub fn set_bpm(&mut self, bpm: f64) {
        self.sequencer.set_bpm(bpm);
    }

    // Track 0 is the click; any other track below TRACKS is a drum
    pub fn load_sample(&mut self, track: usize, left: &[f32], right: &[f32]) {
        if track >= TRACKS { return; }
        let sample = trim_onset(left, right);
        if track == 0 {
            self.click.load(sample);
        } else {
            self.drums.load_sample(track, sample);
        }
    }

    // Dynamic: 0 Ghost, 1 Normal, 2 Accent
    pub fn load_take(&mut self, track: usize, dynamic: usize, take: usize, left: &[f32], right: &[f32]) {
        if track >= TRACKS || dynamic >= DYNAMICS || take >= TAKES { return; }
        self.drums.load_take(track, dynamic, take, trim_onset(left, right));
    }

    pub fn commit_pattern(&mut self, commit: PatternCommit<'_>) -> Result<(), PatternError> {
        self.sequencer.commit_pattern(commit)
    }

    pub fn update_grid(&mut self, track: usize, steps: &[u8]) {
        let _ = self.sequencer.update_grid(track, steps);
    }

    // The next step plays bar 1, on the pulse already running: nothing stops or starts
    pub fn restart_pattern(&mut self) {
        self.sequencer.restart_pattern();
    }

    pub fn set_click_mode(&mut self, mode: u32) {
        self.click.set_mode(mode);
    }

    pub fn pad_mut(&mut self) -> &mut Pad {
        &mut self.pad
    }

    // The tick that sounded in the last block, if any
    pub fn tick(&self) -> Option<Tick> {
        self.sequencer.last_tick()
    }

    // A preset load: the old Trainer stops now, and its counters go with it.
    pub fn replace_trainer(&mut self, settings: TrainerSettings) {
        self.sequencer.replace_trainer(settings);
    }

    pub fn set_trainer(&mut self, settings: TrainerSettings) {
        self.sequencer.set_trainer(settings);
    }

    pub fn fill_buffers(&mut self, out_l: &mut [f32], out_r: &mut [f32]) {
        let click = &mut self.click;
        let drums = &mut self.drums;
        let ran = self.sequencer.advance_block(out_l.len(), |i, event| {
            if let Some(step) = event {
                Self::trigger_instruments(click, drums, &step.velocities);
            }
            let (click_out_l, click_out_r) = click.render();
            let (drums_l, drums_r) = drums.render();
            out_l[i] = click_out_l + drums_l;
            out_r[i] = click_out_r + drums_r;
        });
        if !ran {
            out_l.fill(0.0);
            out_r.fill(0.0);
        }
        self.mix_pad(out_l, out_r);
    }

    fn trigger_instruments(click: &mut Click, drums: &mut Drums, velocities: &[u8; TRACKS]) {
        click.trigger(velocities[0]);
        for track in 1..TRACKS {
            let step = velocities[track];
            if step > 0 {
                drums.trigger(track, step);
            }
        }
    }

    // The pad runs on after the drums' loop, so it never reaches their timing
    fn mix_pad(&mut self, out_l: &mut [f32], out_r: &mut [f32]) {
        self.pad.mix_into(out_l, out_r);
        for sample in out_l.iter_mut().chain(out_r.iter_mut()) {
            *sample = sample.clamp(-1.0, 1.0);
        }
    }

    #[cfg(test)]
    pub(crate) fn trigger_step(&mut self) {
        let step = self.sequencer.trigger_step();
        Self::trigger_instruments(&mut self.click, &mut self.drums, &step.velocities);
    }

    #[cfg(test)]
    pub(crate) fn sequencer(&self) -> &Sequencer {
        &self.sequencer
    }

    #[cfg(test)]
    pub(crate) fn sequencer_mut(&mut self) -> &mut Sequencer {
        &mut self.sequencer
    }

    #[cfg(test)]
    pub(crate) fn drums(&self) -> &Drums {
        &self.drums
    }

    #[cfg(test)]
    pub(crate) fn pad(&self) -> &Pad {
        &self.pad
    }
}

// White-box tests of the mix: each builds an Engine and drives its public & crate seams.
#[cfg(test)]
mod tests {
    use super::*;
    use crate::instruments::drums::GAIN_NORMAL;

    #[test]
    fn test_engine_init() {
        let engine = Engine::new(44100.0);
        assert_eq!(engine.sequencer.bpm(), 120.0);
        assert!(!engine.sequencer.is_playing());

        // At 120 BPM: 2 beats/sec -> 8 steps/sec. At 44100Hz, samples per step = 44100 / 8 = 5512.5
        assert_eq!(engine.sequencer.samples_per_step(), 5512.5);
    }

    #[test]
    fn test_click_synthesis() {
        let mut engine = Engine::new(44100.0);
        engine.update_grid(0, &[2]);
        engine.start();

        let mut buf_l = vec![0.0f32; 100];
        let mut buf_r = vec![0.0f32; 100];

        engine.fill_buffers(&mut buf_l, &mut buf_r);
        assert!(buf_l[1] != 0.0);
        assert_eq!(buf_l[1], buf_r[1]);
    }

    #[test]
    fn test_drum_sample_trigger() {
        let mut engine = Engine::new(44100.0);
        engine.update_grid(1, &[1]);
        engine.start();

        engine.load_sample(1, &[0.5f32, 1.0f32, 0.5f32], &[-0.5f32, -1.0f32, -0.5f32]);

        let mut buf_l = vec![0.0f32; 3];
        let mut buf_r = vec![0.0f32; 3];

        engine.fill_buffers(&mut buf_l, &mut buf_r);

        assert_eq!(buf_l[0], 0.5 * GAIN_NORMAL);
        assert_eq!(buf_r[0], -0.5 * GAIN_NORMAL);
        assert_eq!(buf_l[1], 1.0 * GAIN_NORMAL);
        assert_eq!(buf_r[1], -1.0 * GAIN_NORMAL);
    }

    #[test]
    fn test_trainer_stepped_measures() {
        let mut engine = Engine::new(44100.0);
        engine.set_trainer(TrainerSettings::new(true, 120.0, 130.0, 5.0, StepType::Bars, 2.0, Curve::Stepped).unwrap());
        engine.start();

        for _ in 0..32 {
            engine.trigger_step();
            assert_eq!(engine.sequencer.bpm(), 120.0);
        }

        engine.trigger_step();
        assert_eq!(engine.sequencer.bpm(), 125.0);
        assert_eq!(engine.tick().unwrap().bpm, 125.0);

        for _ in 0..31 {
            engine.trigger_step();
            assert_eq!(engine.sequencer.bpm(), 125.0);
        }
        engine.trigger_step();
        assert_eq!(engine.sequencer.bpm(), 130.0);

        for _ in 0..32 {
            engine.trigger_step();
        }
        assert_eq!(engine.sequencer.bpm(), 130.0);
    }

    #[test]
    fn test_trainer_stepped_seconds() {
        let mut engine = Engine::new(44100.0);
        engine.set_trainer(TrainerSettings::new(true, 120.0, 130.0, 5.0, StepType::Seconds, 0.01, Curve::Stepped).unwrap());
        engine.start();

        let mut buf_l = vec![0.0f32; 441];
        let mut buf_r = vec![0.0f32; 441];
        engine.fill_buffers(&mut buf_l, &mut buf_r);
        assert_eq!(engine.sequencer.bpm(), 120.0);

        let mut rest_l = vec![0.0f32; 88200 - 441];
        let mut rest_r = vec![0.0f32; 88200 - 441];
        engine.fill_buffers(&mut rest_l, &mut rest_r);
        assert_eq!(engine.sequencer.bpm(), 120.0);

        let mut single_l = vec![0.0f32; 1];
        let mut single_r = vec![0.0f32; 1];
        engine.fill_buffers(&mut single_l, &mut single_r);
        assert_eq!(engine.sequencer.bpm(), 125.0);
        assert_eq!(engine.tick().unwrap().index, 0);
    }

    #[test]
    fn test_trainer_smooth_seconds() {
        let mut engine = Engine::new(44100.0);
        engine.set_trainer(TrainerSettings::new(true, 120.0, 130.0, 5.0, StepType::Seconds, 1.0, Curve::Smooth).unwrap());
        engine.start();

        let mut buf_l = vec![0.0f32; 44100];
        let mut buf_r = vec![0.0f32; 44100];

        engine.fill_buffers(&mut buf_l, &mut buf_r);
        assert!((engine.sequencer.bpm() - 125.0).abs() < 0.1);
    }

    #[test]
    fn test_measure_length_looping() {
        let mut engine = Engine::new(44100.0);
        engine.start();
        let units = [12u8; 12];
        let silent = [0u8; 12];
        engine.commit_pattern(PatternCommit { measure_length: 12, bars: 1, step_units: &units, grids: [&silent; TRACKS] }).unwrap();

        for _ in 0..11 {
            engine.trigger_step();
        }
        assert_eq!(engine.sequencer.step_index(), 11);

        engine.trigger_step();
        assert_eq!(engine.sequencer.step_index(), 0);
    }

    #[test]
    fn test_measure_total_duration_no_drift() {
        for length in [12, 15, 16, 20] {
            let mut engine = Engine::new(44100.0);
            let units = vec![12u8; length];
            let silent = vec![0u8; length];
            engine.commit_pattern(PatternCommit { measure_length: length, bars: 1, step_units: &units, grids: [silent.as_slice(); TRACKS] }).unwrap();
            engine.start();

            let mut total_limit = 0.0;
            for _ in 0..length {
                total_limit += engine.sequencer.samples_per_step();
                engine.trigger_step();
            }

            let expected_total = engine.sequencer.samples_per_step() * (length as f64);
            assert!((total_limit - expected_total).abs() < 1e-5, "Drift detected on length {}: total_limit={}, expected={}", length, total_limit, expected_total);
        }
    }

    #[test]
    fn test_click_mode_switching() {
        let mut engine = Engine::new(44100.0);
        engine.load_sample(0, &[0.25f32, 0.25f32, 0.25f32], &[-0.25f32, -0.25f32, -0.25f32]);
        engine.update_grid(0, &[2]);

        // Default mode 0 (synth): starts at sin(0) == 0, then equal L/R sine wave
        engine.start();
        let (mut buf_l, mut buf_r) = (vec![0.0f32; 3], vec![0.0f32; 3]);
        engine.fill_buffers(&mut buf_l, &mut buf_r);
        assert_eq!(buf_l[0], 0.0);
        assert!(buf_l[1] > 0.0 && buf_l[1] == buf_r[1]);

        // Switch to mode 1 (sample): plays the loaded stereo sample directly
        engine.set_click_mode(1);
        engine.start();
        engine.fill_buffers(&mut buf_l, &mut buf_r);
        assert_eq!(buf_l, vec![0.25, 0.25, 0.25]);
        assert_eq!(buf_r, vec![-0.25, -0.25, -0.25]);
    }

    #[test]
    fn test_click_sample_playback() {
        let mut engine = Engine::new(44100.0);
        engine.start();

        let sample_l = vec![0.2f32, 0.4f32, 0.6f32];
        let sample_r = vec![-0.2f32, -0.4f32, -0.6f32];
        engine.load_sample(0, &sample_l, &sample_r);
        engine.set_click_mode(1);
        engine.update_grid(0, &[2, 1]);

        let mut buf_l = vec![0.0f32; 3];
        let mut buf_r = vec![0.0f32; 3];
        engine.fill_buffers(&mut buf_l, &mut buf_r);

        assert_eq!(buf_l[0], 0.2);
        assert_eq!(buf_r[0], -0.2);
        assert_eq!(buf_l[1], 0.4);
        assert_eq!(buf_r[1], -0.4);
        assert_eq!(buf_l[2], 0.6);
        assert_eq!(buf_r[2], -0.6);

        engine.trigger_step();

        let mut buf_l2 = vec![0.0f32; 3];
        let mut buf_r2 = vec![0.0f32; 3];
        engine.fill_buffers(&mut buf_l2, &mut buf_r2);

        assert_eq!(buf_l2[0], 0.2 * 0.5);
        assert_eq!(buf_r2[0], -0.2 * 0.5);
        assert_eq!(buf_l2[1], 0.4 * 0.5);
        assert_eq!(buf_r2[1], -0.4 * 0.5);
    }

    // --- Tuplets: each cell waits its own length (AD-029) ---

    fn units_of(beats: &[usize]) -> Vec<u8> {
        beats.iter().flat_map(|&cells| std::iter::repeat((48 / cells) as u8).take(cells)).collect()
    }

    fn click_engine(bpm: f64, beats: &[usize], clicks: &[usize]) -> Engine {
        let mut engine = Engine::new(44100.0);
        engine.set_bpm(bpm);
        engine.load_sample(0, &[1.0], &[1.0]);
        engine.set_click_mode(1);
        click_layout(&mut engine, beats, clicks);
        engine
    }

    fn click_layout(engine: &mut Engine, beats: &[usize], clicks: &[usize]) {
        let units = units_of(beats);
        let mut grid = vec![0u8; units.len()];
        for &cell in clicks {
            grid[cell] = 2;
        }
        let silent = vec![0u8; units.len()];
        let grids: [&[u8]; TRACKS] = std::array::from_fn(|t| if t == 0 { grid.as_slice() } else { silent.as_slice() });
        engine.commit_pattern(PatternCommit {
            measure_length: 16,
            bars: 1,
            step_units: &units,
            grids,
        }).unwrap();
    }

    fn onsets(engine: &mut Engine, frames: usize, offset: usize) -> Vec<usize> {
        let mut left = vec![0.0f32; frames];
        let mut right = vec![0.0f32; frames];
        engine.fill_buffers(&mut left, &mut right);
        (0..frames).filter(|&i| left[i] != 0.0).map(|i| i + offset).collect()
    }

    fn assert_onsets(actual: &[usize], ideal: &[f64]) {
        assert_eq!(actual.len(), ideal.len(), "onsets {:?}, ideal {:?}", actual, ideal);
        for (&got, &want) in actual.iter().zip(ideal) {
            assert!((got as f64 - want).abs() <= 1.0, "onset {} is more than 1 sample from {}", got, want);
        }
    }

    fn beat_samples(bpm: f64) -> f64 {
        44100.0 * 60.0 / bpm
    }

    #[test]
    fn tup_12_triplet_cells_start_at_thirds() {
        for bpm in [120.0, 137.0] {
            let beat = beat_samples(bpm);
            let mut engine = click_engine(bpm, &[4, 3, 4, 4], &[4, 5, 6]);
            engine.start();
            let heard = onsets(&mut engine, (8.0 * beat) as usize + 10, 0);
            let ideal: Vec<f64> = (0..2).flat_map(|bar| (0..3).map(move |k| bar as f64 * 4.0 * beat + beat + k as f64 * beat / 3.0)).collect();
            assert_onsets(&heard, &ideal);
        }
    }

    #[test]
    fn tup_13_sextuplet_cells_start_at_sixths() {
        for bpm in [120.0, 137.0] {
            let beat = beat_samples(bpm);
            let mut engine = click_engine(bpm, &[4, 6, 4, 4], &[4, 5, 6, 7, 8, 9, 10]);
            engine.start();
            let heard = onsets(&mut engine, (8.0 * beat) as usize + 10, 0);
            let ideal: Vec<f64> = (0..2)
                .flat_map(|bar| (0..7).map(move |k| bar as f64 * 4.0 * beat + beat + k as f64 * beat / 6.0))
                .collect();
            assert_onsets(&heard, &ideal);
        }
    }

    #[test]
    fn tup_16_trainer_counts_a_tuplet_bar_once() {
        let mut engine = Engine::new(44100.0);
        let units = [units_of(&[3, 6, 4, 4]), units_of(&[3, 6, 4, 4])].concat();
        let silent = vec![0u8; units.len()];
        let grids = [silent.as_slice(); TRACKS];
        engine.commit_pattern(PatternCommit { measure_length: 16, bars: 2, step_units: &units, grids }).unwrap();
        engine.set_trainer(TrainerSettings::new(true, 120.0, 130.0, 5.0, StepType::Bars, 2.0, Curve::Stepped).unwrap());
        engine.start();

        for trigger in 1..=34 {
            engine.trigger_step();
            assert_eq!(engine.sequencer.bpm(), 120.0, "trigger {}", trigger);
        }
        engine.trigger_step();
        assert_eq!(engine.sequencer.bpm(), 125.0);
        for trigger in 36..=68 {
            engine.trigger_step();
            assert_eq!(engine.sequencer.bpm(), 125.0, "trigger {}", trigger);
        }
        engine.trigger_step();
        assert_eq!(engine.sequencer.bpm(), 130.0);
    }

    #[test]
    fn tup_40_new_units_play_from_the_next_pass() {
        let beat = beat_samples(120.0);
        let sixteenth = beat / 4.0;
        let mut engine = click_engine(120.0, &[4, 4, 4, 4], &[0, 4, 5, 6, 7]);
        engine.start();

        let first = onsets(&mut engine, 60000, 0);
        assert_onsets(&first, &[0.0, beat, beat + sixteenth, beat + 2.0 * sixteenth, beat + 3.0 * sixteenth]);
        click_layout(&mut engine, &[4, 3, 4, 4], &[0, 4, 5, 6]);

        let next = onsets(&mut engine, 90000, 60000);
        let bar = 4.0 * beat;
        assert_onsets(&next, &[bar, bar + beat, bar + beat + beat / 3.0, bar + beat + 2.0 * beat / 3.0]);
    }

    #[test]
    fn tup_40_a_re_lay_inside_the_playing_beat_waits_for_its_end() {
        let beat = beat_samples(120.0);
        let sixteenth = beat / 4.0;
        let mut engine = click_engine(120.0, &[4, 4, 4, 4], &[0, 4, 5, 6, 7]);
        engine.start();

        onsets(&mut engine, 30000, 0);
        click_layout(&mut engine, &[4, 3, 4, 4], &[0, 4, 5, 6]);
        let next = onsets(&mut engine, 90000, 30000);
        let bar = 4.0 * beat;
        assert_onsets(&next, &[beat + 2.0 * sixteenth, beat + 3.0 * sixteenth, bar, bar + beat, bar + beat + beat / 3.0]);
    }

    #[test]
    fn tup_40_a_re_lay_waiting_for_its_beat_follows_the_newest_layout() {
        let beat = beat_samples(120.0);
        let mut engine = click_engine(120.0, &[4, 4, 4, 4], &[0, 4, 5, 6, 7]);
        engine.start();

        onsets(&mut engine, 30000, 0);
        click_layout(&mut engine, &[4, 3, 4, 4], &[0, 4, 5, 6]);
        click_layout(&mut engine, &[4, 6, 4, 4], &[0, 4, 5, 6, 7, 8, 9]);
        let next = onsets(&mut engine, 120000, 30000);
        let bar = 4.0 * beat;
        let sixths: Vec<f64> = (0..6).map(|k| bar + beat + k as f64 * beat / 6.0).collect();
        assert_onsets(&next, &[&[beat + beat / 2.0, beat + 3.0 * beat / 4.0, bar][..], &sixths].concat());
    }

    #[test]
    fn tup_13_resending_the_same_meter_keeps_the_place() {
        let beats = [6, 6, 4, 4];
        let clicks: Vec<usize> = (0..20).collect();
        let mut steady = click_engine(120.0, &beats, &clicks);
        steady.start();
        let heard = onsets(&mut steady, 90000, 0);

        for split in [10000, 17000, 30000, 50000] {
            let mut engine = click_engine(120.0, &beats, &clicks);
            engine.start();
            let mut resent = onsets(&mut engine, split, 0);
            click_layout(&mut engine, &beats, &clicks);
            resent.extend(onsets(&mut engine, 90000 - split, split));
            assert_eq!(resent, heard, "resent at frame {}", split);
        }
    }

    #[test]
    fn straight_cells_wait_exactly_one_step() {
        let mut engine = Engine::new(44100.0);
        engine.set_bpm(137.0);
        let step = engine.sequencer.samples_per_step();
        click_layout(&mut engine, &[4, 4, 4, 4], &[]);
        engine.sequencer.set_clock_step_units(12);
        assert_eq!(engine.sequencer.step_length(), step);
        engine.sequencer.set_clock_step_units(16);
        assert_eq!(engine.sequencer.step_length(), step * (16.0 / 12.0));
        engine.set_bpm(90.0);
        assert_eq!(engine.sequencer.step_length(), engine.sequencer.samples_per_step() * (16.0 / 12.0));
    }
}
