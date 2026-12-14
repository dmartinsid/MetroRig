// A held note: its saws and the files it reads, crossing from one file to a nearer one
use super::mixes::{DETUNE, FALLBACK, LOWEST_CHORD_NOTE, MIXES, Mix, NO_FILE, SAWS, top_note_gain};
use std::f32::consts::FRAC_PI_2;

// A pad sample keeps its onset, so `Sample` and its trimming are not reused: they would shift the loop points
pub(super) struct PadSample {
    key: u8,
    left: Vec<f32>,
    right: Vec<f32>,
    loop_start: usize,
    loop_end: usize, // Holds the same value as loop_start, so a wrap from one to the other is seamless
}

impl PadSample {
    pub(super) fn new(key: u8, left: Vec<f32>, right: Vec<f32>, loop_start: usize, loop_end: usize) -> Self {
        Self { key, left, right, loop_start, loop_end }
    }

    pub(super) fn key(&self) -> u8 {
        self.key
    }

    #[cfg(test)]
    pub(super) fn loop_end(&self) -> usize {
        self.loop_end
    }
}

#[derive(Clone, Copy)]
pub(super) struct Voice {
    note: u8,
    phases: [f32; SAWS],
    steps: [f32; SAWS], // Phase per frame
    file: usize, // Index into the bank of its slot's timbre, or NO_FILE
    next_file: usize, // A nearer file that came in while the voice sounds
    // SPEC_DEVIATION: on the voice, where the design keeps one sample gain per slot
    // Reason: files arrive one by one, and a held note must move to the nearer file without a click
    file_gain: f32, // Linear, from 0 to 1
    // SPEC_DEVIATION: f64, where the design says f32
    // Reason: past 262,144 frames f32 moves in steps of 1/32 of a frame, which rounds a ratio of 1.059 to 1.0625, 5 cents sharp
    position: f64,
    speed: f64, // Frames of the file per output frame
    // The file a nearer one replaced, read on while the two cross, so the note keeps its level
    past_file: usize,
    past_position: f64,
    past_speed: f64,
    crossing: f32, // Linear, from 0 to 1: how far the voice has moved from past_file to file
}

#[derive(Default)]
pub(super) struct PadLayers {
    pub(super) synth: (f32, f32),
    pub(super) bus: (f32, f32),
    pub(super) past: (f32, f32),
}

impl Voice {
    pub(super) const OFF: Voice = Voice {
        note: 0,
        phases: [0.0; SAWS],
        steps: [0.0; SAWS],
        file: NO_FILE,
        next_file: NO_FILE,
        file_gain: 0.0,
        position: 0.0,
        speed: 1.0,
        past_file: NO_FILE,
        past_position: 0.0,
        past_speed: 1.0,
        crossing: 1.0,
    };

    // Saws start at random phases, or a chord would open with a thump
    pub(super) fn new(note: u8, sample_rate: f32, rng: &mut u32, file: usize, samples: &[PadSample]) -> Voice {
        let mut voice = Voice { note, ..Voice::OFF };
        for saw in 0..SAWS {
            *rng = rng.wrapping_mul(1664525).wrapping_add(1013904223);
            voice.phases[saw] = (*rng >> 8) as f32 / 16777216.0;
            let hz = 440.0 * 2f32.powf((note as f32 + DETUNE[saw] - 69.0) / 12.0);
            voice.steps[saw] = hz / sample_rate;
        }
        voice.use_file(file, samples);
        voice.file_gain = if voice.file == NO_FILE { 0.0 } else { 1.0 };
        voice
    }

    pub(super) fn note(&self) -> u8 {
        self.note
    }

    pub(super) fn set_next_file(&mut self, file: usize) {
        self.next_file = file;
    }

    #[cfg(test)]
    pub(super) fn file(&self) -> usize {
        self.file
    }

    #[cfg(test)]
    pub(super) fn next_file(&self) -> usize {
        self.next_file
    }

    pub(super) fn mix_frame(
        &mut self,
        gain: f32,
        bank: &[PadSample],
        mix: &Mix,
        file_rise: f32,
        layers: &mut PadLayers,
    ) {
        // SPEC_DEVIATION: a cosine, where the design says 1 - file_gain
        // Reason: it mirrors the sine the files rise on, so the swap keeps its level, as every other crossfade here does
        let synth_gain = if mix.synth == 0.0 && self.file_gain < 1.0 && self.note >= LOWEST_CHORD_NOTE {
            MIXES[FALLBACK].synth * (self.file_gain * FRAC_PI_2).cos()
        } else {
            mix.synth
        };
        let synth_gain = synth_gain * top_note_gain(self.note);
        for saw in 0..SAWS {
            let phase = self.phases[saw] + self.steps[saw];
            let phase = if phase >= 1.0 { phase - 1.0 } else { phase };
            self.phases[saw] = phase;
            let pan = saw as f32 / (SAWS - 1) as f32;
            let value = (phase * 2.0 - 1.0) * gain * synth_gain;
            layers.synth.0 += value * (1.0 - pan);
            layers.synth.1 += value * pan;
        }
        self.approach_file(bank, file_rise);
        if self.file != NO_FILE || self.past_file != NO_FILE {
            let file_gain = if self.file_gain < 1.0 { (self.file_gain * FRAC_PI_2).sin() } else { 1.0 };
            let (sample_left, sample_right) = self.read_files(bank);
            let file_left = sample_left * gain * file_gain * mix.samples;
            let file_right = sample_right * gain * file_gain * mix.samples;
            layers.bus.0 += file_left * mix.chorus;
            layers.bus.1 += file_right * mix.chorus;
            layers.past.0 += file_left * (1.0 - mix.chorus);
            layers.past.1 += file_right * (1.0 - mix.chorus);
        }
    }

    fn use_file(&mut self, file: usize, samples: &[PadSample]) {
        self.file = file;
        self.next_file = file;
        self.position = 0.0;
        if let Some(sample) = samples.get(file) {
            self.speed = 2f64.powf((self.note as f64 - sample.key as f64) / 12.0);
        }
    }

    // Takes a nearer file that came in: from no file it fades in, and from another file the two cross, so neither
    // the note's level nor, in Orchestra, the absence of a synth moves. A third file waits for the crossing to end
    fn approach_file(&mut self, samples: &[PadSample], rise: f32) {
        if self.next_file != self.file && self.past_file == NO_FILE {
            if self.file != NO_FILE {
                (self.past_file, self.past_position, self.past_speed) = (self.file, self.position, self.speed);
                self.crossing = 0.0;
            }
            self.use_file(self.next_file, samples);
        }
        if self.file != NO_FILE {
            self.file_gain = (self.file_gain + rise).min(1.0);
        }
        if self.past_file != NO_FILE {
            self.crossing = (self.crossing + rise).min(1.0);
            if self.crossing == 1.0 {
                self.past_file = NO_FILE;
            }
        }
    }

    // One frame of the voice's files, the one it leaves and the one it takes on equal-power curves
    fn read_files(&mut self, samples: &[PadSample]) -> (f32, f32) {
        let (mut left, mut right) = (0.0, 0.0);
        let (taking, leaving) = if self.past_file == NO_FILE {
            (1.0, 0.0)
        } else {
            ((self.crossing * FRAC_PI_2).sin(), (self.crossing * FRAC_PI_2).cos())
        };
        if let Some(sample) = samples.get(self.file) {
            let (file_left, file_right) = read(sample, &mut self.position, self.speed);
            (left, right) = (file_left * taking, file_right * taking);
        }
        if let Some(sample) = samples.get(self.past_file) {
            let (file_left, file_right) = read(sample, &mut self.past_position, self.past_speed);
            (left, right) = (left + file_left * leaving, right + file_right * leaving);
        }
        (left, right)
    }
}

fn read(sample: &PadSample, position: &mut f64, speed: f64) -> (f32, f32) {
    let index = *position as usize;
    let fraction = (*position - index as f64) as f32;
    let left = sample.left[index] + fraction * (sample.left[index + 1] - sample.left[index]);
    let right = sample.right[index] + fraction * (sample.right[index + 1] - sample.right[index]);
    *position += speed;
    while *position >= sample.loop_end as f64 {
        *position -= (sample.loop_end - sample.loop_start) as f64;
    }
    (left, right)
}
