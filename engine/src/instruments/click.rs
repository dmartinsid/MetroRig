// The click: a decaying sine, or a loaded sample, on each step of track 0
use crate::dsp::sample::Sample;

enum ClickMode {
    Synth { phase: f32, freq: f32, amp: f32 },
    Sample { active: bool, offset: usize },
}

pub struct Click {
    sample_rate: f32,
    mode: ClickMode,
    accent: bool,
    sample: Option<Sample>,
}

impl Click {
    pub fn new(sample_rate: f32) -> Self {
        Click {
            sample_rate,
            mode: ClickMode::Synth { phase: 0.0, freq: 0.0, amp: 0.0 },
            accent: false,
            sample: None,
        }
    }

    pub fn set_mode(&mut self, mode: u32) {
        match (mode, &self.mode) {
            (0, ClickMode::Synth { .. }) | (1.., ClickMode::Sample { .. }) => {}
            (0, _) => self.mode = ClickMode::Synth { phase: 0.0, freq: 0.0, amp: 0.0 },
            (_, _) => self.mode = ClickMode::Sample { active: false, offset: 0 },
        }
    }

    pub fn load(&mut self, sample: Sample) {
        self.sample = Some(sample);
    }

    pub fn trigger(&mut self, step: u8) {
        if step > 0 {
            self.accent = step == 2;
            match &mut self.mode {
                ClickMode::Synth { phase, freq, amp } => {
                    *freq = if self.accent { 880.0 } else { 440.0 };
                    *amp = 1.0;
                    *phase = 0.0;
                }
                ClickMode::Sample { active, offset } => {
                    if self.sample.is_some() {
                        *active = true;
                        *offset = 0;
                    }
                }
            }
        }
    }

    pub fn reset(&mut self) {
        self.accent = false;
        match &mut self.mode {
            ClickMode::Synth { phase, freq, amp } => {
                *phase = 0.0;
                *freq = 0.0;
                *amp = 0.0;
            }
            ClickMode::Sample { active, offset } => {
                *active = false;
                *offset = 0;
            }
        }
    }

    // One frame: synthesize the click (decaying sine wave) or play the sample
    pub fn render(&mut self) -> (f32, f32) {
        match &mut self.mode {
            ClickMode::Synth { phase, freq, amp } => {
                if *amp > 0.0 {
                    let click_out = (*phase * 2.0 * std::f32::consts::PI).sin() * *amp;
                    *phase += *freq / self.sample_rate;
                    if *phase >= 1.0 {
                        *phase -= 1.0;
                    }
                    *amp *= 0.9995; // Decay rate
                    if *amp < 0.001 {
                        *amp = 0.0;
                    }
                    (click_out * 0.5, click_out * 0.5)
                } else {
                    (0.0, 0.0)
                }
            }
            ClickMode::Sample { active, offset } => {
                if !*active {
                    return (0.0, 0.0);
                }
                if let Some(ref sample) = self.sample {
                    if *offset < sample.left_channel.len() {
                        let vol = if self.accent { 1.0 } else { 0.5 };
                        let out = (sample.left_channel[*offset] * vol, sample.right_channel[*offset] * vol);
                        *offset += 1;
                        out
                    } else {
                        *active = false;
                        (0.0, 0.0)
                    }
                } else {
                    *active = false;
                    (0.0, 0.0)
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn click_enum_switches_between_synth_and_sample_cleanly() {
        let mut click = Click::new(44100.0);
        click.load(Sample {
            left_channel: vec![0.4, 0.8],
            right_channel: vec![-0.4, -0.8],
        });

        // Default synth mode starts at sin(0) == 0, then oscillates symmetrically
        click.trigger(2);
        assert_eq!(click.render(), (0.0, 0.0));
        let (l, r) = click.render();
        assert!(l > 0.0 && l == r);

        // Switching to sample mode resets state cleanly and plays sample at accent/normal levels
        click.set_mode(1);
        assert_eq!(click.render(), (0.0, 0.0));
        click.trigger(2);
        assert_eq!(click.render(), (0.4, -0.4));
        assert_eq!(click.render(), (0.8, -0.8));
        assert_eq!(click.render(), (0.0, 0.0));

        click.trigger(1);
        assert_eq!(click.render(), (0.2, -0.2));
        click.reset();
        assert_eq!(click.render(), (0.0, 0.0));
    }
}
