// When steps fall, what each step holds, and how the Trainer moves the tempo
mod clock;
mod pattern;
mod trainer;

use self::clock::Clock;
use self::pattern::Pattern;
use self::trainer::Trainer;

pub use self::pattern::{PatternError, STEPS_COUNT, TRACKS};
pub use self::trainer::{Curve, StepType, TrainerSettings};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Tick {
    pub index: usize,
    pub bpm: f64,
    pub active_mask: u16,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct StepEvent {
    pub tick: Tick,
    pub velocities: [u8; TRACKS],
}

pub struct PatternCommit<'a> {
    pub measure_length: usize,
    pub bars: usize,
    pub step_units: &'a [u8],
    pub grids: [&'a [u8]; TRACKS],
}

pub struct Sequencer {
    sample_rate: f32,
    playing: bool,
    clock: Clock,
    pattern: Pattern,
    trainer: Trainer,
    last_tick: Option<Tick>,
}

impl Sequencer {
    pub fn new(sample_rate: f32) -> Self {
        Sequencer {
            sample_rate,
            playing: false,
            clock: Clock::new(sample_rate),
            pattern: Pattern::new(),
            trainer: Trainer::new(),
            last_tick: None,
        }
    }

    pub fn start(&mut self) {
        if let Some(bpm) = self.trainer.on_start(self.playing) {
            self.clock.set_bpm(bpm);
        }
        self.playing = true;
        self.pattern.restart();
        self.clock.start();
    }

    pub fn stop(&mut self) {
        self.playing = false;
    }

    pub fn is_playing(&self) -> bool {
        self.playing
    }

    pub fn bpm(&self) -> f64 {
        self.clock.bpm()
    }

    pub fn set_bpm(&mut self, bpm: f64) -> bool {
        if bpm <= 0.0 || !bpm.is_finite() {
            return false;
        }
        self.clock.set_bpm(bpm);
        true
    }

    pub fn commit_pattern(&mut self, commit: PatternCommit<'_>) -> Result<(), PatternError> {
        let delay = self.pattern.commit_pattern(
            commit.measure_length,
            commit.bars,
            commit.step_units,
            commit.grids,
        )?;
        if delay > 0 {
            self.clock.delay_units(delay);
        }
        Ok(())
    }

    pub fn update_grid(&mut self, track: usize, steps: &[u8]) -> Result<(), PatternError> {
        self.pattern.update_grid(track, steps)
    }

    pub fn restart_pattern(&mut self) {
        self.pattern.restart();
    }

    // Legacy split setters kept until T14 switches FFI to atomic engine_commit_pattern
    pub fn set_measure_length(&mut self, length: usize) {
        self.pattern.set_measure_length(length);
    }

    pub fn set_bars(&mut self, bars: usize) {
        self.pattern.set_bars(bars);
    }

    pub fn set_step_units(&mut self, units: &[u8]) {
        let at = self.pattern.next_start();
        if self.pattern.set_step_units(units) {
            self.clock.delay_units(self.pattern.wait_from(at));
        }
    }

    pub fn set_trainer(&mut self, settings: TrainerSettings) {
        self.trainer.set(settings, self.playing);
    }

    pub fn replace_trainer(&mut self, settings: TrainerSettings) {
        self.trainer.replace(settings, self.playing);
    }

    pub fn last_tick(&self) -> Option<Tick> {
        self.last_tick
    }

    pub fn advance_block(&mut self, frames: usize, mut on_frame: impl FnMut(usize, Option<StepEvent>)) -> bool {
        self.last_tick = None;
        if !self.playing {
            return false;
        }
        for i in 0..frames {
            let event = self.advance_frame();
            on_frame(i, event);
        }
        true
    }

    pub fn advance_frame(&mut self) -> Option<StepEvent> {
        if !self.playing {
            return None;
        }
        if !self.clock.is_first_hit() {
            let next = self.trainer.on_frame(
                self.clock.bpm(),
                self.clock.samples_per_step(),
                self.pattern.measure_length(),
                self.sample_rate,
            );
            if let Some(bpm) = next {
                self.clock.set_bpm(bpm);
            }
        }
        if self.clock.advance() {
            Some(self.trigger_step())
        } else {
            None
        }
    }

    pub(crate) fn trigger_step(&mut self) -> StepEvent {
        if self.pattern.is_bar_start() {
            let first = self.clock.end_first_hit();
            if let Some(bpm) = self.trainer.on_bar_start(first, self.clock.bpm(), self.sample_rate) {
                self.clock.set_bpm(bpm);
            }
        }

        let velocities = self.pattern.velocities();
        let mut active_mask: u16 = 0;
        for (track, &vel) in velocities.iter().enumerate() {
            if vel > 0 {
                active_mask |= 1u16 << track;
            }
        }
        let tick = Tick {
            index: self.pattern.index(),
            bpm: self.clock.bpm(),
            active_mask,
        };
        self.last_tick = Some(tick);

        // The cell that sounded sets the wait for the next one
        self.clock.set_step_units(self.pattern.units());
        self.pattern.advance();

        StepEvent { tick, velocities }
    }

    #[cfg(test)]
    pub(crate) fn samples_per_step(&self) -> f64 {
        self.clock.samples_per_step()
    }

    #[cfg(test)]
    pub(crate) fn step_length(&self) -> f64 {
        self.clock.step_length
    }

    #[cfg(test)]
    pub(crate) fn set_clock_step_units(&mut self, units: u8) {
        self.clock.set_step_units(units);
    }

    #[cfg(test)]
    pub(crate) fn step_index(&self) -> usize {
        self.pattern.index()
    }

    #[cfg(test)]
    pub(crate) fn set_step_index(&mut self, index: usize) {
        self.pattern.step_index = index;
    }

    #[cfg(test)]
    pub(crate) fn measure_length(&self) -> usize {
        self.pattern.measure_length()
    }

    #[cfg(test)]
    pub(crate) fn bars(&self) -> usize {
        self.pattern.bars
    }

    #[cfg(test)]
    pub(crate) fn cells(&self) -> usize {
        self.pattern.length()
    }

    #[cfg(test)]
    pub(crate) fn track_step(&self, track: usize, index: usize) -> u8 {
        self.pattern.tracks[track].steps[index]
    }

    #[cfg(test)]
    pub(crate) fn trainer_settings(&self) -> TrainerSettings {
        self.trainer.settings
    }
}

#[cfg(test)]
mod tests;
