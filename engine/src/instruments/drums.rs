// The kit: a single sample or a bank of takes per track, played at the step's dynamic
use crate::dsp::sample::Sample;

pub const TRACKS: usize = 13; // 0: Click, then the kit in src/domain/kit.ts
pub const DYNAMICS: usize = 3;
pub const TAKES: usize = 3;
const DYNAMIC_GHOST: usize = 0;
const DYNAMIC_NORMAL: usize = 1;
const DYNAMIC_ACCENT: usize = 2;
const HI_HAT_TRACK: usize = 3;
const OPEN_HAT_TRACK: usize = 4;
const FADE_SECONDS: f32 = 0.005;
pub const GAIN_NORMAL: f32 = 0.7;
pub const GAIN_ACCENT: f32 = 1.0;
pub const GAIN_GHOST: f32 = 0.3;
const TRACK_VOLUMES: [f32; TRACKS] = [0.8, 1.0, 0.9, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.9, 0.9, 0.9, 0.9];

#[derive(Clone, Copy)]
enum Source {
    Single,
    Take(usize, usize), // Dynamic, take
}

#[derive(Clone, Copy)]
struct ActiveVoice {
    source: Source,
    offset: usize,
    level: f32, // Gain locked to the step that started this voice
}

// A replaced hit, ringing out under the hit that replaced it
#[derive(Clone, Copy)]
struct FadingVoice {
    source: Source,
    offset: usize,
    level: f32,
    elapsed: usize, // Frames of the fade already played
}

// A step's value is its dynamic: 1 normal, 2 accent, 3 ghost
fn step_gain(step: u8) -> f32 {
    match step {
        2 => GAIN_ACCENT,
        3 => GAIN_GHOST,
        _ => GAIN_NORMAL,
    }
}

fn step_dynamic(step: u8) -> usize {
    match step {
        2 => DYNAMIC_ACCENT,
        3 => DYNAMIC_GHOST,
        _ => DYNAMIC_NORMAL,
    }
}

struct DrumTrack {
    sample: Option<Sample>,
    bank: [[Option<Sample>; TAKES]; DYNAMICS],
    next_take: [usize; DYNAMICS],
    active: Option<ActiveVoice>,
    fading: Option<FadingVoice>,
    volume: f32,
}

impl DrumTrack {
    fn new(volume: f32) -> Self {
        Self {
            sample: None,
            bank: std::array::from_fn(|_| std::array::from_fn(|_| None)),
            next_take: [0; DYNAMICS],
            active: None,
            fading: None,
            volume,
        }
    }

    fn trigger(&mut self, step: u8) {
        if let Some(source) = self.next_source(step) {
            if let Some(replaced) = self.active {
                self.fading = Some(FadingVoice {
                    source: replaced.source,
                    offset: replaced.offset,
                    level: replaced.level,
                    elapsed: 0,
                });
            }
            // A take plays at its recorded level, with its trim already in the sample
            let level = match source {
                Source::Single => self.volume * step_gain(step),
                Source::Take(..) => 1.0,
            };
            self.active = Some(ActiveVoice { source, offset: 0, level });
        }
    }

    // A hard cut, with no fade
    fn choke(&mut self) {
        self.active = None;
    }

    fn reset(&mut self) {
        self.next_take = [0; DYNAMICS];
        self.active = None;
        self.fading = None;
    }

    fn stop(&mut self) {
        self.fading = None;
    }

    fn mix_frame(&mut self, fade_frames: usize, drums_l: &mut f32, drums_r: &mut f32) {
        if let Some(mut voice) = self.active {
            match self.voice_frame(voice.source, voice.offset) {
                Some((left, right)) => {
                    *drums_l += left * voice.level;
                    *drums_r += right * voice.level;
                    voice.offset += 1;
                    self.active = Some(voice);
                }
                None => self.active = None,
            }
        }

        if let Some(voice) = self.fading {
            let frame = self.voice_frame(voice.source, voice.offset);
            if let Some((left, right)) = frame {
                let ramp = 1.0 - voice.elapsed as f32 / fade_frames as f32;
                *drums_l += left * voice.level * ramp;
                *drums_r += right * voice.level * ramp;
            }
            let elapsed = voice.elapsed + 1;
            self.fading = (frame.is_some() && elapsed < fade_frames)
                .then_some(FadingVoice { offset: voice.offset + 1, elapsed, ..voice });
        }
    }

    // A track with a bank plays it. Only a track without one plays its single sample.
    fn next_source(&mut self, step: u8) -> Option<Source> {
        for dynamic in [step_dynamic(step), DYNAMIC_NORMAL, DYNAMIC_ACCENT, DYNAMIC_GHOST] {
            let first = self.next_take[dynamic];
            for offset in 0..TAKES {
                let take = (first + offset) % TAKES;
                if self.bank[dynamic][take].is_some() {
                    self.next_take[dynamic] = (take + 1) % TAKES;
                    return Some(Source::Take(dynamic, take));
                }
            }
        }
        self.sample.is_some().then_some(Source::Single)
    }

    // A voice's frame, or None past the end of its recording
    fn voice_frame(&self, source: Source, offset: usize) -> Option<(f32, f32)> {
        let sample = match source {
            Source::Single => self.sample.as_ref(),
            Source::Take(dynamic, take) => self.bank[dynamic][take].as_ref(),
        }?;
        Some((*sample.left_channel.get(offset)?, sample.right_channel[offset]))
    }
}

pub struct Drums {
    tracks: [DrumTrack; TRACKS],
    fade_frames: usize,
}

impl Drums {
    pub fn new(sample_rate: f32) -> Self {
        Drums {
            tracks: std::array::from_fn(|track| DrumTrack::new(TRACK_VOLUMES[track])),
            fade_frames: (sample_rate * FADE_SECONDS).round() as usize,
        }
    }

    pub fn load_sample(&mut self, track: usize, sample: Sample) {
        self.tracks[track].sample = Some(sample);
    }

    // Dynamic: 0 Ghost, 1 Normal, 2 Accent
    pub fn load_take(&mut self, track: usize, dynamic: usize, take: usize, sample: Sample) {
        self.tracks[track].bank[dynamic][take] = Some(sample);
    }

    pub fn trigger(&mut self, track: usize, step: u8) {
        // A closing hat cuts the open one, as on a real stand
        if track == HI_HAT_TRACK {
            self.tracks[OPEN_HAT_TRACK].choke();
        }
        self.tracks[track].trigger(step);
    }

    // Play: the takes start over and nothing rings on
    pub fn reset(&mut self) {
        for track in &mut self.tracks {
            track.reset();
        }
    }

    pub fn stop(&mut self) {
        for track in &mut self.tracks {
            track.stop();
        }
    }

    // One frame of every drum voice
    pub fn render(&mut self) -> (f32, f32) {
        let mut drums_l = 0.0;
        let mut drums_r = 0.0;
        for track in &mut self.tracks[1..TRACKS] {
            track.mix_frame(self.fade_frames, &mut drums_l, &mut drums_r);
        }
        (drums_l, drums_r)
    }

    #[cfg(test)]
    pub(crate) fn sample(&self, track: usize) -> Option<&Sample> {
        self.tracks[track].sample.as_ref()
    }

    #[cfg(test)]
    pub(crate) fn take(&self, track: usize, dynamic: usize, take: usize) -> Option<&Sample> {
        self.tracks[track].bank[dynamic][take].as_ref()
    }

    #[cfg(test)]
    pub(crate) fn has_any_take(&self) -> bool {
        self.tracks.iter().any(|track| track.bank.iter().flatten().any(Option::is_some))
    }

    #[cfg(test)]
    pub(crate) fn is_fading(&self, track: usize) -> bool {
        self.tracks[track].fading.is_some()
    }

    #[cfg(test)]
    pub(crate) fn is_any_fading(&self) -> bool {
        self.tracks.iter().any(|track| track.fading.is_some())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn constant_sample(value: f32, len: usize) -> Sample {
        Sample {
            left_channel: vec![value; len],
            right_channel: vec![value; len],
        }
    }

    #[test]
    fn deep_22_closed_hat_chokes_open_hat_internally() {
        // 1. Closed-hat-only trigger hard-cuts the open hat with no fade tail, even without a closed-hat sample
        let mut drums = Drums::new(44100.0);
        drums.load_sample(OPEN_HAT_TRACK, constant_sample(1.0, 500));
        drums.trigger(OPEN_HAT_TRACK, 1);
        for _ in 0..10 {
            let (l, _) = drums.render();
            assert_eq!(l, TRACK_VOLUMES[OPEN_HAT_TRACK] * GAIN_NORMAL);
        }

        // Unrelated track (snare) leaves open hat ringing
        drums.trigger(2, 1);
        assert_eq!(drums.render().0, TRACK_VOLUMES[OPEN_HAT_TRACK] * GAIN_NORMAL);

        // Closed hat cuts open hat hard with no fading tail
        drums.trigger(HI_HAT_TRACK, 1);
        assert!(!drums.is_fading(OPEN_HAT_TRACK));
        assert_eq!(drums.render(), (0.0, 0.0));

        // 2. Simultaneous closed + open hat on the same step (1..TRACKS order: 3 then 4) starts open hat clean
        let mut drums = Drums::new(44100.0);
        drums.load_sample(OPEN_HAT_TRACK, constant_sample(1.0, 500));
        drums.trigger(OPEN_HAT_TRACK, 1);
        for _ in 0..10 {
            let _ = drums.render();
        }
        drums.trigger(HI_HAT_TRACK, 1);
        drums.trigger(OPEN_HAT_TRACK, 1);
        assert!(!drums.is_fading(OPEN_HAT_TRACK));
        let (l, r) = drums.render();
        assert_eq!(l, TRACK_VOLUMES[OPEN_HAT_TRACK] * GAIN_NORMAL);
        assert_eq!(r, TRACK_VOLUMES[OPEN_HAT_TRACK] * GAIN_NORMAL);
    }
}
