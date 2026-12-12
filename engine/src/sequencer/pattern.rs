// What each step of each track holds, and which step plays next
pub const TRACKS: usize = 13; // 0: Click, then the kit in src/domain/kit.ts
pub const STEPS_COUNT: usize = 192; // 4 bars of the longest bar
pub const BAR_STEPS_MAX: usize = 48; // The cells of one bar: 8 beats of sextuplets
pub const MEASURE_LENGTH_MAX: usize = 32; // A bar's straight sixteenths
pub const BARS_MAX: usize = 4;
const STRAIGHT_UNITS: u8 = 12; // A cell's length in twelfths of a sixteenth: 12 straight, 16 triplet, 8 sextuplet
const BEAT_UNITS: usize = 4 * STRAIGHT_UNITS as usize; // A quarter note, the span one tuplet fills

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PatternError {
    InvalidMeasureLength,
    InvalidBars,
    InvalidStepUnits,
    InvalidTrack,
    InvalidGridLength,
}

pub struct SequencerTrack {
    pub(crate) steps: [u8; STEPS_COUNT], // 0 = Off, 1 = Low, 2 = High
}

// A layout that re-lays the beat now playing waits for that beat to end (TUP-40),
// carrying its grids with it since they count its cells. Stored inline (AD-017).
struct PendingLayout {
    due: usize, // When it takes over, in twelfths of a sixteenth from the pattern start
    units: [u8; STEPS_COUNT],
    bar_start: [bool; STEPS_COUNT],
    cells: usize,
    steps: [[u8; STEPS_COUNT]; TRACKS],
}

pub struct Pattern {
    pub(crate) tracks: [SequencerTrack; TRACKS],
    pub(crate) step_index: usize,
    pub(crate) measure_length: usize, // The straight sixteenths of one bar
    pub(crate) bars: usize,
    units: [u8; STEPS_COUNT], // Each cell's length
    bar_start: [bool; STEPS_COUNT],
    pub(crate) cells: usize,
    pending: Option<PendingLayout>,
}

impl Pattern {
    pub fn new() -> Self {
        let mut pattern = Pattern {
            tracks: std::array::from_fn(|_| SequencerTrack { steps: [0; STEPS_COUNT] }),
            step_index: 0,
            measure_length: 16,
            bars: 1,
            units: [STRAIGHT_UNITS; STEPS_COUNT],
            bar_start: [false; STEPS_COUNT],
            cells: 0,
            pending: None,
        };
        pattern.straighten();
        pattern
    }

    // Validates meter, bars, cell units, and all 13 grids before mutating any state.
    // Returns the clock wait adjustment (in twelfths of a sixteenth) needed to hold the pulse.
    pub fn commit_pattern(
        &mut self,
        measure_length: usize,
        bars: usize,
        units: &[u8],
        grids: [&[u8]; TRACKS],
    ) -> Result<usize, PatternError> {
        let bar_start = validate_units(measure_length, bars, units)?;
        if grids.iter().any(|grid| grid.len() != units.len()) {
            return Err(PatternError::InvalidGridLength);
        }

        if measure_length != self.measure_length || bars != self.bars {
            self.pending = None;
            self.measure_length = measure_length;
            self.bars = bars;
            self.install_active(units, bar_start, grids);
            self.keep_step_in_pattern();
            return Ok(0);
        }

        // Unchanged layout with nothing waiting: update all 13 grids in place, preserving beat and Tuplet state
        if self.pending.is_none() && self.cells == units.len() && &self.units[..self.cells] == units {
            self.write_active_grids(grids);
            return Ok(0);
        }

        // A layout that changes the beat now playing waits for its end; any other takes over now
        let at = self.next_start();
        let due = (at + BEAT_UNITS - 1) / BEAT_UNITS * BEAT_UNITS;
        if due != at && due <= self.pass() && !self.same_cells(units, at, due) {
            let mut pending_units = [STRAIGHT_UNITS; STEPS_COUNT];
            pending_units[..units.len()].copy_from_slice(units);
            let mut pending_steps = [[0u8; STEPS_COUNT]; TRACKS];
            for (dst, src) in pending_steps.iter_mut().zip(grids) {
                dst[..src.len()].copy_from_slice(src);
            }
            self.pending = Some(PendingLayout {
                due,
                units: pending_units,
                bar_start,
                cells: units.len(),
                steps: pending_steps,
            });
            return Ok(0);
        }

        self.pending = None;
        self.install_active(units, bar_start, grids);
        self.move_to(at);
        Ok(self.wait_from(at))
    }

    fn install_active(&mut self, units: &[u8], bar_start: [bool; STEPS_COUNT], grids: [&[u8]; TRACKS]) {
        self.units[..units.len()].copy_from_slice(units);
        self.bar_start = bar_start;
        self.cells = units.len();
        self.write_active_grids(grids);
    }

    fn write_active_grids(&mut self, grids: [&[u8]; TRACKS]) {
        for (track, src) in self.tracks.iter_mut().zip(grids) {
            track.steps[..src.len()].copy_from_slice(src);
            track.steps[src.len()..].fill(0);
        }
    }

    // The steps past the given ones are cleared. While a layout waits, the grid counts its cells and waits too
    pub fn update_grid(&mut self, track: usize, steps: &[u8]) -> Result<(), PatternError> {
        if track >= TRACKS {
            return Err(PatternError::InvalidTrack);
        }
        if steps.len() > STEPS_COUNT {
            return Err(PatternError::InvalidGridLength);
        }
        let track_steps = match self.pending.as_mut() {
            Some(pending) => &mut pending.steps[track],
            None => &mut self.tracks[track].steps,
        };
        track_steps[..steps.len()].copy_from_slice(steps);
        track_steps[steps.len()..].fill(0);
        Ok(())
    }

    // The same length again changes nothing, so the layout and the place in it hold
    pub fn set_measure_length(&mut self, length: usize) -> bool {
        if length == 0 || length > MEASURE_LENGTH_MAX {
            return false;
        }
        if length == self.measure_length {
            return true;
        }
        self.measure_length = length;
        self.straighten();
        true
    }

    pub fn set_bars(&mut self, bars: usize) -> bool {
        if bars == 0 || bars > BARS_MAX {
            return false;
        }
        if bars == self.bars {
            return true;
        }
        self.bars = bars;
        self.straighten();
        true
    }

    // Every cell a sixteenth, as many as the bars hold. A waiting layout no longer fits, so it goes
    fn straighten(&mut self) {
        self.take_pending();
        self.cells = self.measure_length * self.bars;
        self.units[..self.cells].fill(STRAIGHT_UNITS);
        for (cell, start) in self.bar_start[..self.cells].iter_mut().enumerate() {
            *start = cell % self.measure_length == 0;
        }
        self.keep_step_in_pattern();
    }

    // Each cell's length. Refused, keeping the last good layout: more than STEPS_COUNT cells, a length
    // other than 8, 12 or 16, a bar past BAR_STEPS_MAX cells, or lengths that do not fill the bars exactly
    pub fn set_step_units(&mut self, units: &[u8]) -> bool {
        let Ok(bar_start) = validate_units(self.measure_length, self.bars, units) else {
            return false;
        };
        // A layout that changes the beat now playing waits for its end; any other takes over now
        let at = self.next_start();
        let due = (at + BEAT_UNITS - 1) / BEAT_UNITS * BEAT_UNITS;
        if due != at && due <= self.pass() && !self.same_cells(units, at, due) {
            let steps = match &self.pending {
                Some(existing) => existing.steps,
                None => std::array::from_fn(|t| self.tracks[t].steps),
            };
            let mut pending_units = [STRAIGHT_UNITS; STEPS_COUNT];
            pending_units[..units.len()].copy_from_slice(units);
            self.pending = Some(PendingLayout {
                due,
                units: pending_units,
                bar_start,
                cells: units.len(),
                steps,
            });
            return true;
        }
        self.pending = None;
        self.units[..units.len()].copy_from_slice(units);
        self.bar_start = bar_start;
        self.cells = units.len();
        self.move_to(at);
        true
    }

    // Whether `units` holds the same cells as the playing layout from `from` to `to`
    fn same_cells(&self, units: &[u8], from: usize, to: usize) -> bool {
        cells_between(&self.units[..self.cells], from, to).eq(cells_between(units, from, to))
    }

    // The next cell keeps its time from the pattern start: the first cell starting there or after it
    fn move_to(&mut self, at: usize) {
        self.step_index = 0;
        while self.step_index < self.cells && self.next_start() < at {
            self.step_index += 1;
        }
        self.keep_step_in_pattern();
    }

    // The waiting layout and its grids take over, if one waits
    fn take_pending(&mut self) {
        let Some(pending) = self.pending.take() else {
            return;
        };
        self.units = pending.units;
        self.bar_start = pending.bar_start;
        self.cells = pending.cells;
        for (track, steps) in self.tracks.iter_mut().zip(pending.steps) {
            track.steps = steps;
        }
    }

    // One pass over every bar, in twelfths of a sixteenth
    fn pass(&self) -> usize {
        self.measure_length * self.bars * STRAIGHT_UNITS as usize
    }

    // When the next cell starts, in twelfths of a sixteenth from the pattern start
    pub fn next_start(&self) -> usize {
        self.units[..self.step_index].iter().map(|&unit| unit as usize).sum()
    }

    // How long a wait that ended at `at` must go on for the next cell to start, in twelfths of a sixteenth
    pub fn wait_from(&self, at: usize) -> usize {
        let pass = self.pass();
        (self.next_start() + pass - at) % pass
    }

    fn keep_step_in_pattern(&mut self) {
        if self.step_index >= self.length() {
            self.step_index = 0;
        }
    }

    // The next step plays bar 1, in the newest layout
    pub fn restart(&mut self) {
        self.take_pending();
        self.step_index = 0;
    }

    pub fn step(&self, track: usize) -> u8 {
        self.tracks[track].steps[self.step_index]
    }

    pub fn velocities(&self) -> [u8; TRACKS] {
        std::array::from_fn(|track| self.tracks[track].steps[self.step_index])
    }

    pub fn is_bar_start(&self) -> bool {
        self.bar_start[self.step_index]
    }

    // The length of the cell about to play, in twelfths of a sixteenth
    pub fn units(&self) -> u8 {
        self.units[self.step_index]
    }

    // The playing beat ends where a waiting layout is due, and the next cell is the new layout's
    pub fn advance(&mut self) {
        self.step_index = (self.step_index + 1) % self.length();
        if let Some(due) = self.pending.as_ref().map(|p| p.due) {
            let boundary = due % self.pass();
            if self.next_start() == boundary {
                self.take_pending();
                self.move_to(boundary);
            }
        }
    }

    pub fn index(&self) -> usize {
        self.step_index
    }

    pub fn measure_length(&self) -> usize {
        self.measure_length
    }

    pub fn length(&self) -> usize {
        self.cells
    }
}

fn validate_units(measure_length: usize, bars: usize, units: &[u8]) -> Result<[bool; STEPS_COUNT], PatternError> {
    if measure_length == 0 || measure_length > MEASURE_LENGTH_MAX {
        return Err(PatternError::InvalidMeasureLength);
    }
    if bars == 0 || bars > BARS_MAX {
        return Err(PatternError::InvalidBars);
    }
    if units.is_empty() || units.len() > STEPS_COUNT {
        return Err(PatternError::InvalidStepUnits);
    }
    let bar_units = measure_length * STRAIGHT_UNITS as usize;
    let mut bar_start = [false; STEPS_COUNT];
    let (mut filled, mut bar_cells, mut seen_bars) = (0, 0, 0);
    for (cell, &unit) in units.iter().enumerate() {
        if ![8, 12, 16].contains(&unit) {
            return Err(PatternError::InvalidStepUnits);
        }
        bar_start[cell] = filled == 0;
        filled += unit as usize;
        bar_cells += 1;
        if filled > bar_units || bar_cells > BAR_STEPS_MAX {
            return Err(PatternError::InvalidStepUnits);
        }
        if filled == bar_units {
            (filled, bar_cells, seen_bars) = (0, 0, seen_bars + 1);
        }
    }
    if filled != 0 || seen_bars != bars {
        return Err(PatternError::InvalidStepUnits);
    }
    Ok(bar_start)
}

// Each cell's start and length, for the cells that start from `from` up to `to`
fn cells_between(units: &[u8], from: usize, to: usize) -> impl Iterator<Item = (usize, u8)> + '_ {
    let cells = units.iter().scan(0, |start, &unit| {
        let cell = (*start, unit);
        *start += unit as usize;
        Some(cell)
    });
    cells.filter(move |&(start, _)| start >= from && start < to)
}

#[cfg(test)]
mod tests {
    use super::*;

    // A 4/4 bar's units with the given beats as cells: 4 straight, 3 triplet, 6 sextuplet
    fn bar_units(beats: &[usize]) -> Vec<u8> {
        beats.iter().flat_map(|&cells| std::iter::repeat((48 / cells) as u8).take(cells)).collect()
    }

    fn bar_starts(pattern: &mut Pattern) -> Vec<usize> {
        pattern.restart();
        let mut starts = Vec::new();
        for _ in 0..pattern.length() {
            if pattern.is_bar_start() {
                starts.push(pattern.index());
            }
            pattern.advance();
        }
        starts
    }

    fn make_grids(cells: usize, overrides: &[(usize, &[u8])]) -> Vec<Vec<u8>> {
        let mut grids = vec![vec![0u8; cells]; TRACKS];
        for &(track, steps) in overrides {
            grids[track] = steps.to_vec();
        }
        grids
    }

    fn commit(pattern: &mut Pattern, measure_length: usize, bars: usize, units: &[u8], grids: &[Vec<u8>]) -> Result<usize, PatternError> {
        let refs: [&[u8]; TRACKS] = std::array::from_fn(|t| grids[t].as_slice());
        pattern.commit_pattern(measure_length, bars, units, refs)
    }

    #[test]
    fn bar_starts_follow_the_running_sum_of_units() {
        let mut pattern = Pattern::new();
        pattern.set_measure_length(16);
        pattern.set_bars(2);
        let units: Vec<u8> = [bar_units(&[4, 3, 4, 4]), bar_units(&[6, 4, 4, 4])].concat();
        assert!(pattern.set_step_units(&units));
        assert_eq!(pattern.length(), 33);
        assert_eq!(bar_starts(&mut pattern), vec![0, 15]);
        assert_eq!(pattern.index(), 0); // 33 cells wrap to the first
        pattern.step_index = 4;
        assert_eq!(pattern.units(), 16);
        pattern.step_index = 15;
        assert_eq!(pattern.units(), 8);
    }

    #[test]
    fn tup_17_bar_holds_48_cells_and_pattern_192() {
        let mut pattern = Pattern::new();
        pattern.set_measure_length(32);
        let sextuplets = bar_units(&[6; 8]);
        assert_eq!(sextuplets.len(), 48);
        assert!(pattern.set_step_units(&sextuplets));
        assert_eq!(pattern.length(), 48);

        pattern.set_bars(4);
        let four = sextuplets.repeat(4);
        assert!(pattern.set_step_units(&four));
        assert_eq!(pattern.length(), 192);
        assert_eq!(bar_starts(&mut pattern), vec![0, 48, 96, 144]);
        let grid = [1u8; STEPS_COUNT];
        assert!(pattern.update_grid(1, &grid).is_ok());
        assert_eq!(pattern.tracks[1].steps[191], 1);

        // A 49th cell in one bar is refused, and the layout stays
        pattern.set_bars(1);
        assert!(pattern.set_step_units(&sextuplets));
        assert!(!pattern.set_step_units(&[8; 49]));
        assert_eq!(pattern.length(), 48);
        assert!(!pattern.set_step_units(&[8; STEPS_COUNT + 1]));
        assert!(pattern.update_grid(1, &[1u8; STEPS_COUNT + 1]).is_err());
    }

    #[test]
    fn refused_units_keep_the_last_good_layout() {
        let mut pattern = Pattern::new();
        let good = bar_units(&[4, 3, 4, 4]);
        assert!(pattern.set_step_units(&good));

        let mut wrong_unit = good.clone();
        wrong_unit[0] = 10;
        let short = bar_units(&[4, 3, 4]);
        let long = bar_units(&[4, 3, 4, 4, 4]);
        let two_bars = [good.clone(), good.clone()].concat();
        for (units, what) in [(&wrong_unit, "a unit of 10"), (&short, "a short bar"), (&long, "a long bar"), (&two_bars, "2 bars in a 1-bar pattern"), (&vec![], "no cells")] {
            assert!(!pattern.set_step_units(units), "{}", what);
            assert_eq!(pattern.length(), 15, "{}", what);
            assert_eq!(bar_starts(&mut pattern), vec![0], "{}", what);
        }

        // A cell that crosses the bar line is refused
        pattern.set_bars(2);
        let crossing: Vec<u8> = [vec![12; 15], vec![16], vec![8], vec![12; 15]].concat();
        assert_eq!(crossing.iter().map(|&u| u as usize).sum::<usize>(), 2 * 16 * 12);
        assert!(!pattern.set_step_units(&crossing));
        assert_eq!(pattern.length(), 32);
    }

    #[test]
    fn length_and_bars_reset_the_units_to_straight() {
        let mut pattern = Pattern::new();
        assert!(pattern.set_step_units(&bar_units(&[3, 3, 3, 3])));
        pattern.step_index = 11;
        assert!(pattern.set_measure_length(12));
        assert_eq!(pattern.length(), 12);
        assert_eq!(pattern.index(), 11);
        assert_eq!(pattern.units(), 12);
        assert!(pattern.set_step_units(&bar_units(&[6, 6, 6])));
        assert!(pattern.set_bars(2));
        assert_eq!(pattern.length(), 24);
        assert_eq!(bar_starts(&mut pattern), vec![0, 12]);
        assert!(!pattern.set_measure_length(33)); // The straight bar stops at 32 sixteenths
    }

    #[test]
    fn new_units_keep_the_next_cell_on_its_time() {
        let mut pattern = Pattern::new();
        // Cell 15 is past the triplets' 12 cells: it plays out its beat, and bar 1 starts the triplets
        pattern.step_index = 15;
        assert!(pattern.set_step_units(&bar_units(&[3, 3, 3, 3])));
        assert_eq!(pattern.index(), 15);
        pattern.advance();
        assert_eq!((pattern.index(), pattern.length()), (0, 12));
        // Cell 10 of the triplets starts at 160 twelfths, in beat 4. A re-lay of beat 1 takes over now,
        // on the cell that starts at 160 in the new layout
        pattern.step_index = 10;
        assert!(pattern.set_step_units(&bar_units(&[6, 3, 3, 3])));
        assert_eq!(pattern.index(), 13);
        assert_eq!(pattern.wait_from(160), 0);
    }

    #[test]
    fn tup_40_a_re_lay_of_the_playing_beat_waits_with_its_grids() {
        let mut pattern = Pattern::new();
        assert!(pattern.set_step_units(&bar_units(&[3, 3, 3, 3])));
        assert!(pattern.update_grid(1, &[1; 12]).is_ok());
        pattern.step_index = 10; // Beat 4's second triplet cell

        // Beat 4 becomes sixteenths: the triplet and its grid play out, the new ones wait for bar 1
        assert!(pattern.set_step_units(&bar_units(&[4, 4, 4, 4])));
        assert!(pattern.update_grid(1, &[2; 16]).is_ok());
        assert_eq!((pattern.index(), pattern.units(), pattern.step(1), pattern.length()), (10, 16, 1, 12));
        pattern.advance();
        assert_eq!((pattern.index(), pattern.units(), pattern.step(1)), (11, 16, 1));
        pattern.advance();
        assert_eq!((pattern.index(), pattern.units(), pattern.step(1), pattern.length()), (0, 12, 2, 16));

        // A change of length drops a waiting layout; a restart takes it now
        pattern.step_index = 2;
        assert!(pattern.set_step_units(&bar_units(&[6, 4, 4, 4])));
        assert_eq!(pattern.length(), 16);
        pattern.restart();
        assert_eq!((pattern.index(), pattern.units(), pattern.length()), (0, 8, 18));
        pattern.step_index = 3;
        assert!(pattern.set_step_units(&bar_units(&[4, 4, 4, 4])));
        assert!(pattern.set_measure_length(12));
        assert_eq!((pattern.length(), pattern.units()), (12, 12));
    }

    #[test]
    fn the_same_length_and_bars_keep_the_layout_and_the_place() {
        let mut pattern = Pattern::new();
        assert!(pattern.set_step_units(&bar_units(&[6, 6, 4, 4])));
        pattern.step_index = 10;
        assert!(pattern.set_measure_length(16));
        assert!(pattern.set_bars(1));
        assert_eq!((pattern.index(), pattern.next_start(), pattern.length()), (10, 80, 20));
    }

    #[test]
    fn deep_15_pending_layout_stages_and_promotes_atomically() {
        let mut pattern = Pattern::new();
        let triplet_units = bar_units(&[3, 3, 3, 3]);
        let triplet_grids = make_grids(12, &[(0, &[2; 12]), (1, &[1; 12]), (2, &[0; 12])]);
        assert_eq!(commit(&mut pattern, 16, 1, &triplet_units, &triplet_grids), Ok(0));
        assert!(pattern.pending.is_none());

        // Move mid-beat into beat 4 (cell 10 of 12, units = 16)
        pattern.step_index = 10;

        // Invalid commits fail before mutating anything (measure length, bars, units, mismatched grid length)
        let bad_grids = make_grids(15, &[(2, &[3; 15])]);
        assert_eq!(commit(&mut pattern, 0, 1, &triplet_units, &triplet_grids), Err(PatternError::InvalidMeasureLength));
        assert_eq!(commit(&mut pattern, 33, 1, &triplet_units, &triplet_grids), Err(PatternError::InvalidMeasureLength));
        assert_eq!(commit(&mut pattern, 16, 0, &triplet_units, &triplet_grids), Err(PatternError::InvalidBars));
        assert_eq!(commit(&mut pattern, 16, 5, &triplet_units, &triplet_grids), Err(PatternError::InvalidBars));
        assert_eq!(commit(&mut pattern, 16, 1, &[10; 12], &triplet_grids), Err(PatternError::InvalidStepUnits));
        assert_eq!(commit(&mut pattern, 16, 1, &bar_units(&[4, 4, 4, 4]), &bad_grids), Err(PatternError::InvalidGridLength));
        assert!(pattern.pending.is_none());
        assert_eq!((pattern.index(), pattern.length(), pattern.step(1), pattern.step(2)), (10, 12, 1, 0));

        // Idempotent commit preserves active beat & Tuplet layout while updating grids in place
        let updated_triplet_grids = make_grids(12, &[(0, &[2; 12]), (1, &[3; 12])]);
        assert_eq!(commit(&mut pattern, 16, 1, &triplet_units, &updated_triplet_grids), Ok(0));
        assert!(pattern.pending.is_none());
        assert_eq!((pattern.index(), pattern.length(), pattern.units(), pattern.step(1)), (10, 12, 16, 3));

        // Mid-beat re-lay stages into a single Option<PendingLayout> with all 13 new grids
        let straight_units = bar_units(&[4, 4, 4, 4]);
        let straight_grids = make_grids(16, &[(0, &[1; 16]), (2, &[2; 16])]);
        assert_eq!(commit(&mut pattern, 16, 1, &straight_units, &straight_grids), Ok(0));
        assert!(pattern.pending.is_some());
        // Active sounding layout and grids stay untouched until beat 4 finishes
        assert_eq!((pattern.index(), pattern.length(), pattern.units(), pattern.step(1), pattern.step(2)), (10, 12, 16, 3, 0));

        pattern.advance(); // Cell 11: still inside beat 4 of old layout
        assert!(pattern.pending.is_some());
        assert_eq!((pattern.index(), pattern.length(), pattern.units(), pattern.step(1), pattern.step(2)), (11, 12, 16, 3, 0));

        pattern.advance(); // Beat 4 ends: PendingLayout promotes atomically (units + all 13 grids)
        assert!(pattern.pending.is_none());
        assert_eq!((pattern.index(), pattern.length(), pattern.units(), pattern.step(0), pattern.step(1), pattern.step(2)), (0, 16, 12, 1, 0, 2));

        // Restart promotes any staged PendingLayout immediately at cell 0
        pattern.step_index = 2;
        let sext_units = bar_units(&[6, 4, 4, 4]);
        let sext_grids = make_grids(18, &[(3, &[2; 18])]);
        assert_eq!(commit(&mut pattern, 16, 1, &sext_units, &sext_grids), Ok(0));
        assert!(pattern.pending.is_some());
        pattern.restart();
        assert!(pattern.pending.is_none());
        assert_eq!((pattern.index(), pattern.length(), pattern.units(), pattern.step(3)), (0, 18, 8, 2));
    }
}
