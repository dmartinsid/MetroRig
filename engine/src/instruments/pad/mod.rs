// The chord pad: held chords mixed over the drums. The page says which notes to hold; everything else
// runs here, on the audio thread, where only `load` may allocate: a chord starts, changes and stops on fixed arrays.
mod mixes;
mod slot;
mod voice;

use crate::dsp::chorus::Chorus;
use crate::dsp::reverb::{Reverb, REVERB_DRY};
use mixes::*;
use slot::Slot;
use voice::PadSample;
use std::f32::consts::TAU;

fn low_pass(poles: &mut [f32; 2], input: f32, smoothing: f32) {
    poles[0] += smoothing * (input - poles[0]);
    poles[1] += smoothing * (poles[0] - poles[1]);
}

// A tie goes to the higher file, as FreePats maps its keys
fn nearest_file_in(bank: &[PadSample], loading: Option<usize>, note: u8) -> usize {
    let usable = loading.unwrap_or(bank.len());
    (0..usable)
        .min_by_key(|&file| (bank[file].key().abs_diff(note), u8::MAX - bank[file].key()))
        .unwrap_or(NO_FILE)
}

pub struct Pad {
    sample_rate: f32,
    slots: [Slot; MAX_CHORDS],
    pending: [u8; MAX_NOTES], // The newest click, waiting for a free slot
    pending_count: usize,
    pending_timbre: u8,
    order: u64,
    banks: [Vec<PadSample>; TIMBRES],
    // While a timbre loads, how many of its files new and held notes may read: those it had when the load began
    loading: [Option<usize>; TIMBRES],
    volume: f32,
    volume_target: f32,
    output_gain: f32,
    filter_left: [f32; 2],
    filter_right: [f32; 2],
    cutoff_phase: f32,
    chorus: Chorus,
    reverb: Reverb,
    random: u32,
    silent: bool,
}

impl Pad {
    pub fn new(sample_rate: f32) -> Pad {
        Pad {
            sample_rate,
            slots: [Slot::OFF; MAX_CHORDS],
            pending: [0; MAX_NOTES],
            pending_count: 0,
            pending_timbre: 0,
            order: 0,
            banks: std::array::from_fn(|_| Vec::new()),
            loading: [None; TIMBRES],
            volume: DEFAULT_VOLUME,
            volume_target: DEFAULT_VOLUME,
            output_gain: OUTPUT_GAIN,
            filter_left: [0.0; 2],
            filter_right: [0.0; 2],
            cutoff_phase: 0.0,
            chorus: Chorus::new(sample_rate),
            reverb: Reverb::new(sample_rate),
            random: 12345,
            silent: true,
        }
    }

    pub fn play(&mut self, notes: &[u8], timbre: u8) {
        if timbre as usize >= TIMBRES {
            return;
        }
        let notes = &notes[..notes.len().min(MAX_NOTES)];
        self.silent = false;
        self.pending_count = 0;
        let returning = self.slots.iter().position(|slot| slot.holds(notes, timbre));
        for slot in &mut self.slots {
            slot.fade_out();
        }
        if let Some(index) = returning {
            self.order += 1;
            self.slots[index].resume(self.order, self.sample_rate);
        } else if let Some(free) = self.slots.iter().position(|slot| slot.is_free()) {
            self.start(free, notes, timbre);
        } else {
            self.pending[..notes.len()].copy_from_slice(notes);
            self.pending_count = notes.len();
            self.pending_timbre = timbre;
            let oldest = (0..MAX_CHORDS).min_by_key(|&index| self.slots[index].order()).unwrap_or(0);
            self.slots[oldest].begin_evict(self.sample_rate);
        }
    }

    pub fn stop(&mut self) {
        self.pending_count = 0;
        for slot in &mut self.slots {
            slot.fade_out();
        }
    }

    pub fn load(&mut self, timbre: u8, key: u8, left: &[f32], right: &[f32], loop_start: usize, loop_end: usize) {
        let frames = left.len().min(right.len());
        let loop_end = loop_end.min(frames.saturating_sub(1));
        if loop_start >= loop_end || timbre as usize >= TIMBRES {
            return; // A rounded loop point must not reach the audio thread as an out-of-bounds read
        }
        if MIXES[timbre as usize].samples == 0.0 {
            return;
        }
        let sample = PadSample::new(key, left[..frames].to_vec(), right[..frames].to_vec(), loop_start, loop_end);
        self.banks[timbre as usize].push(sample);
        self.retarget(timbre);
    }

    // The files that arrive from here on wait for load_end, so a chord holds on what it had until the whole timbre is in
    pub fn load_begin(&mut self, timbre: u8) {
        if let Some(loading) = self.loading.get_mut(timbre as usize) {
            *loading = Some(loading.unwrap_or(self.banks[timbre as usize].len()));
        }
    }

    // Whatever failed, every note now reads the nearest file that loaded, and a held chord fades its files in
    pub fn load_end(&mut self, timbre: u8) {
        if let Some(loading) = self.loading.get_mut(timbre as usize) {
            *loading = None;
            self.retarget(timbre);
        }
    }

    fn retarget(&mut self, timbre: u8) {
        let bank = &self.banks[timbre as usize];
        let loading = self.loading[timbre as usize];
        for slot in &mut self.slots {
            slot.retarget(timbre, |note| nearest_file_in(bank, loading, note));
        }
    }

    pub fn set_volume(&mut self, volume: f32) {
        self.volume_target = volume.clamp(0.0, 1.0);
    }

    pub fn is_silent(&self) -> bool {
        self.silent
    }

    pub fn mix_into(&mut self, left: &mut [f32], right: &mut [f32]) {
        if self.silent {
            return;
        }
        let mut peak = 0f32;
        let volume_step = 1.0 / (VOLUME_SECONDS * self.sample_rate);
        for (out_left, out_right) in left.iter_mut().zip(right.iter_mut()) {
            let ((synth_left, synth_right), (bus_left, bus_right), (past_left, past_right)) = self.layers();
            // SPEC_DEVIATION: the chorus takes the sample layer alone, where PAD-19 says the pad
            // Reason: as in demo 4. Over the synth too, its comb puts 6 dB between chords, against PAD-14's 3 dB
            let (file_left, file_right) = self.chorus.run(bus_left, bus_right);
            let (pad_left, pad_right) = self.reverb.run(synth_left + file_left, synth_right + file_right);
            // SPEC_DEVIATION: the samples past the chorus also pass the reverb by, where the design sends them through it
            // Reason: its combs ring on the tuned low notes of the Orchestra, which put 6 dB between chords against TIM-18's 3 dB
            let (pad_left, pad_right) = (pad_left + past_left * REVERB_DRY, pad_right + past_right * REVERB_DRY);
            peak = peak.max(pad_left.abs()).max(pad_right.abs());
            self.volume += (self.volume_target - self.volume).clamp(-volume_step, volume_step);
            *out_left += pad_left * self.volume * self.output_gain;
            *out_right += pad_right * self.volume * self.output_gain;
        }
        if peak < SILENCE && self.slots.iter().all(|slot| slot.is_free()) {
            self.silent = true;
            self.chorus.clear();
            self.reverb.clear();
            self.filter_left = [0.0; 2];
            self.filter_right = [0.0; 2];
        }
    }

    fn start(&mut self, index: usize, notes: &[u8], timbre: u8) {
        self.order += 1;
        let bank = &self.banks[timbre as usize];
        let loading = self.loading[timbre as usize];
        self.slots[index].start(
            notes,
            timbre,
            self.order,
            self.sample_rate,
            &mut self.random,
            bank,
            |note| nearest_file_in(bank, loading, note),
        );
    }

    #[cfg(test)]
    fn nearest_file(&self, timbre: u8, note: u8) -> usize {
        nearest_file_in(&self.banks[timbre as usize], self.loading[timbre as usize], note)
    }

    // One frame of every chord, before the effects and the volume: the synth layer, the samples for the effects,
    // and the samples that pass them by
    fn layers(&mut self) -> ((f32, f32), (f32, f32), (f32, f32)) {
        let mut synth = (0.0, 0.0);
        let mut bus = (0.0, 0.0);
        let mut past = (0.0, 0.0);
        let file_rise = 1.0 / (FADE_SECONDS * self.sample_rate);
        for slot in &mut self.slots {
            let timbre = slot.timbre() as usize;
            slot.render_frame(&self.banks[timbre], &MIXES[timbre], file_rise, &mut synth, &mut bus, &mut past);
        }

        if self.pending_count > 0 {
            if let Some(free) = self.slots.iter().position(|slot| slot.is_free()) {
                let (pending, count) = (self.pending, self.pending_count);
                self.pending_count = 0;
                self.start(free, &pending[..count], self.pending_timbre);
            }
        }

        self.cutoff_phase = (self.cutoff_phase + CUTOFF_LFO_HZ / self.sample_rate).fract();
        let cutoff = CUTOFF_HZ + CUTOFF_SWING_HZ * (TAU * self.cutoff_phase).sin();
        let smoothing = 1.0 - (-TAU * cutoff / self.sample_rate).exp();
        low_pass(&mut self.filter_left, synth.0, smoothing);
        low_pass(&mut self.filter_right, synth.1, smoothing);
        (
            (self.filter_left[1] * SYNTH_GAIN, self.filter_right[1] * SYNTH_GAIN),
            (bus.0 * SAMPLE_GAIN, bus.1 * SAMPLE_GAIN),
            (past.0 * SAMPLE_GAIN, past.1 * SAMPLE_GAIN),
        )
    }
}

#[cfg(test)]
mod tests;
