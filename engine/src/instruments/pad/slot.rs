// A chord in one of the Pad's slots, and the fade that brings it in or out
use super::mixes::{EVICTION_SECONDS, FADE_SECONDS, MAX_NOTES, Mix};
use super::voice::{PadSample, Voice};
use std::f32::consts::FRAC_PI_2;

#[derive(Clone, Copy)]
pub(super) struct Slot {
    timbre: u8, // Part of what a slot holds, so the same notes in another timbre are another chord to fade to
    notes: [u8; MAX_NOTES],
    voices: [Voice; MAX_NOTES],
    count: usize, // 0 while the slot is free
    gain: f32, // Keeps chords of any size at one level
    level: f32, // Linear, from 0 to 1, so a fade continues from wherever it stands
    target: f32,
    fade_step: f32, // Level per frame
    evicting: bool, // Its 20 ms already run, so a later click must not restart them
    order: u64, // Higher is newer
}

impl Slot {
    pub(super) const OFF: Slot = Slot {
        timbre: 0,
        notes: [0; MAX_NOTES],
        voices: [Voice::OFF; MAX_NOTES],
        count: 0,
        gain: 0.0,
        level: 0.0,
        target: 0.0,
        fade_step: 0.0,
        evicting: false,
        order: 0,
    };

    pub(super) fn is_free(&self) -> bool {
        self.count == 0
    }

    pub(super) fn holds(&self, notes: &[u8], timbre: u8) -> bool {
        self.count > 0 && self.timbre == timbre && &self.notes[..self.count] == notes
    }

    pub(super) fn order(&self) -> u64 {
        self.order
    }

    pub(super) fn timbre(&self) -> u8 {
        self.timbre
    }

    #[allow(clippy::too_many_arguments)]
    pub(super) fn start(
        &mut self,
        notes: &[u8],
        timbre: u8,
        order: u64,
        sample_rate: f32,
        rng: &mut u32,
        bank: &[PadSample],
        mut nearest: impl FnMut(u8) -> usize,
    ) {
        for (voice, &note) in notes.iter().enumerate() {
            self.voices[voice] = Voice::new(note, sample_rate, rng, nearest(note), bank);
        }
        self.timbre = timbre;
        self.notes[..notes.len()].copy_from_slice(notes);
        self.count = notes.len();
        self.gain = 1.0 / (notes.len().max(1) as f32).sqrt();
        self.level = 0.0;
        self.target = 1.0;
        self.fade_step = 1.0 / (FADE_SECONDS * sample_rate);
        self.evicting = false;
        self.order = order;
    }

    pub(super) fn resume(&mut self, order: u64, sample_rate: f32) {
        self.target = 1.0;
        self.fade_step = 1.0 / (FADE_SECONDS * sample_rate);
        self.evicting = false;
        self.order = order; // It stopped being the oldest, so the next eviction must not cut it
    }

    pub(super) fn fade_out(&mut self) {
        self.target = 0.0;
    }

    // From any level, so the slot is free 20 ms from now however far its fade has gone
    pub(super) fn begin_evict(&mut self, sample_rate: f32) {
        if !self.evicting {
            self.evicting = true;
            self.fade_step = self.level / (EVICTION_SECONDS * sample_rate);
        }
    }

    pub(super) fn retarget(&mut self, timbre: u8, mut nearest: impl FnMut(u8) -> usize) {
        if self.timbre != timbre {
            return;
        }
        for voice in &mut self.voices[..self.count] {
            voice.set_next_file(nearest(voice.note()));
        }
    }

    pub(super) fn render_frame(
        &mut self,
        bank: &[PadSample],
        mix: &Mix,
        file_rise: f32,
        synth: &mut (f32, f32),
        bus: &mut (f32, f32),
        past: &mut (f32, f32),
    ) {
        let gain = self.fade_gain();
        for voice in &mut self.voices[..self.count] {
            voice.mix_frame(gain, bank, mix, file_rise, synth, bus, past);
        }
    }

    // Equal power, because two chords are unrelated: a crossfade keeps its loudness
    fn fade_gain(&mut self) -> f32 {
        self.level = if self.level < self.target {
            (self.level + self.fade_step).min(self.target)
        } else {
            (self.level - self.fade_step).max(self.target)
        };
        if self.level == 0.0 && self.target == 0.0 {
            self.count = 0;
        }
        self.gain * (self.level * FRAC_PI_2).sin()
    }

    #[cfg(test)]
    pub(super) fn note_count(&self) -> usize {
        self.count
    }

    #[cfg(test)]
    pub(super) fn notes(&self) -> &[u8] {
        &self.notes[..self.count]
    }

    #[cfg(test)]
    pub(super) fn level(&self) -> f32 {
        self.level
    }

    #[cfg(test)]
    pub(super) fn target(&self) -> f32 {
        self.target
    }

    #[cfg(test)]
    pub(super) fn voices(&self) -> &[Voice] {
        &self.voices[..self.count]
    }
}
