import { describe, it, expect } from 'vitest';
import {
  FIGURES,
  MAX_MEASURE_STEPS,
  applyGroove,
  changeTimeSignature,
  editCell,
  extractGroove,
  locateCell,
  normalizePattern,
  patternCells,
  readBar,
  type Pattern,
} from '../src/domain/pattern';
import { barBeatCells } from '../src/domain/layout';
import { TRACKS } from '../src/domain/kit';

const CLICK = 0;
const KICK = 1;
const SNARE = 2;
const HI_HAT = 3;

const figure = (id: string) => FIGURES.find(f => f.id === id)!;
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

function rockBar(): Pattern {
  const steps = (hits: number[]) => range(0, 16).map(step => (hits.includes(step) ? 1 : 0));
  return normalizePattern({
    timeSignature: '4/4',
    measureLength: 16,
    bars: 1,
    gridData: {
      [CLICK]: steps([0, 4, 8, 12]),
      [KICK]: steps([0, 8]),
      [SNARE]: steps([4, 12]),
      [HI_HAT]: steps([0, 2, 4, 6, 8, 10, 12, 14]),
    },
  });
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}

describe('Pattern', () => {
  it('tup_01 triplet lays 3 cells and 3 hits', () => {
    const original = deepFreeze(rockBar());
    const outcome = editCell(original, { bar: 0, cell: 13, trackId: SNARE, figure: figure('triplet') });
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.layoutChanged).toBe(true);
    const { pattern } = outcome;
    expect(pattern.beatCells).toEqual([[4, 4, 4, 3]]);
    for (const steps of Object.values(pattern.gridData)) expect(steps).toHaveLength(15);
    expect(pattern.gridData[SNARE].slice(12)).toEqual([1, 1, 1]);
    expect(pattern.gridData[SNARE].slice(0, 12)).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
    // The other tracks' beat 4 holds 3 cells: hi-hat eighths land on 0 and 1/3, click stays on the beat
    expect(pattern.gridData[HI_HAT].slice(12)).toEqual([1, 1, 0]);
    expect(pattern.gridData[CLICK].slice(12)).toEqual([1, 0, 0]);
    expect(pattern.gridData[KICK].slice(12)).toEqual([0, 0, 0]);
  });

  it('tup_02 triplet rest lays 3 empty cells', () => {
    const outcome = editCell(rockBar(), { bar: 0, cell: 12, trackId: SNARE, figure: figure('triplet_rest') });
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.layoutChanged).toBe(true);
    expect(outcome.pattern.beatCells).toEqual([[4, 4, 4, 3]]);
    for (const steps of Object.values(outcome.pattern.gridData)) expect(steps).toHaveLength(15);
    expect(outcome.pattern.gridData[SNARE].slice(12)).toEqual([0, 0, 0]);
    expect(outcome.pattern.gridData[HI_HAT].slice(12)).toEqual([1, 1, 0]);
  });

  it('tup_03 sextuplet lays 6 cells and 6 hits', () => {
    const outcome = editCell(rockBar(), { bar: 0, cell: 5, trackId: SNARE, figure: figure('sextuplet') });
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.layoutChanged).toBe(true);
    expect(outcome.pattern.beatCells).toEqual([[4, 6, 4, 4]]);
    for (const steps of Object.values(outcome.pattern.gridData)) expect(steps).toHaveLength(18);
    expect(outcome.pattern.gridData[SNARE].slice(4, 10)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(outcome.pattern.gridData[SNARE].slice(10)).toEqual([0, 0, 0, 0, 1, 0, 0, 0]);
    // Eighths at 0 and 1/2 of the beat land on sextuplet cells 0 and 3
    expect(outcome.pattern.gridData[HI_HAT].slice(4, 10)).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it('tup_04 sextuplet rest lays 6 empty cells', () => {
    const outcome = editCell(rockBar(), { bar: 0, cell: 4, trackId: SNARE, figure: figure('sextuplet_rest') });
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.layoutChanged).toBe(true);
    expect(outcome.pattern.beatCells).toEqual([[4, 6, 4, 4]]);
    for (const steps of Object.values(outcome.pattern.gridData)) expect(steps).toHaveLength(18);
    expect(outcome.pattern.gridData[SNARE].slice(4, 10)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(outcome.pattern.gridData[CLICK].slice(4, 10)).toEqual([1, 0, 0, 0, 0, 0]);
  });

  it('tup_05 straight figure returns a tuplet beat to 4 cells', () => {
    const first = editCell(rockBar(), { bar: 0, cell: 4, trackId: SNARE, figure: figure('triplet') });
    expect(first.changed).toBe(true);
    if (!first.changed) return;
    const second = editCell(first.pattern, { bar: 0, cell: 6, trackId: SNARE, figure: figure('eighths') });
    expect(second.changed).toBe(true);
    if (!second.changed) return;
    expect(second.layoutChanged).toBe(true);
    expect(second.pattern.beatCells).toBeUndefined();
    for (const steps of Object.values(second.pattern.gridData)) expect(steps).toHaveLength(16);
    expect(second.pattern.gridData[SNARE].slice(4, 8)).toEqual([1, 0, 1, 0]);
    expect(second.pattern.gridData[SNARE].slice(12, 16)).toEqual([1, 0, 0, 0]);

    // A straight figure after a tuplet beat lands on that beat's own cells without changing layout
    const mixed1 = editCell(rockBar(), { bar: 0, cell: 0, trackId: SNARE, figure: figure('sextuplet') });
    expect(mixed1.changed).toBe(true);
    if (!mixed1.changed) return;
    const mixed2 = editCell(mixed1.pattern, { bar: 0, cell: 6 + 4, trackId: KICK, figure: figure('gallop') });
    expect(mixed2.changed).toBe(true);
    if (!mixed2.changed) return;
    expect(mixed2.layoutChanged).toBe(false);
    expect(mixed2.pattern.gridData[KICK].slice(10, 14)).toEqual([1, 0, 1, 1]);
    expect(barBeatCells(mixed2.pattern, 0)).toEqual([6, 4, 4, 4]);
  });

  it('a tuplet figure in one bar of four leaves the other bars', () => {
    const single = rockBar();
    const fourBarGrid: Record<number, number[]> = {};
    for (const { id } of TRACKS) {
      const bar = single.gridData[id];
      fourBarGrid[id] = [...bar, ...bar, ...bar, ...bar];
    }
    const base = normalizePattern({ timeSignature: '4/4', measureLength: 16, bars: 4, gridData: fourBarGrid });
    const before = structuredClone(base.gridData);

    const outcome = editCell(base, { bar: 1, cell: 9, trackId: SNARE, figure: figure('triplet') });
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.pattern.beatCells).toEqual([[4, 4, 4, 4], [4, 4, 3, 4], [4, 4, 4, 4], [4, 4, 4, 4]]);
    expect(patternCells(outcome.pattern)).toBe(63);
    for (const [id, steps] of Object.entries(outcome.pattern.gridData)) {
      expect(steps.slice(0, 16)).toEqual(before[Number(id)].slice(0, 16));
      expect(steps.slice(31)).toEqual(before[Number(id)].slice(32));
    }
    expect(outcome.pattern.gridData[SNARE].slice(24, 27)).toEqual([1, 1, 1]);
  });

  it('a tuplet figure in 6/8 changes nothing', () => {
    const pattern = deepFreeze(normalizePattern({
      timeSignature: '6/8',
      measureLength: 12,
      bars: 1,
      gridData: { [SNARE]: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0] },
    }));
    for (const id of ['triplet', 'triplet_rest', 'sextuplet', 'sextuplet_rest']) {
      expect(editCell(pattern, { bar: 0, cell: 3, trackId: SNARE, figure: figure(id) })).toEqual({
        changed: false,
        reason: 'unsupported-tuplet',
      });
    }

    // A straight figure stamps its quarter note and clips cleanly at measure end
    const straight = editCell(pattern, { bar: 0, cell: 5, trackId: SNARE, figure: figure('sixteenths') });
    expect(straight.changed).toBe(true);
    if (!straight.changed) return;
    expect(straight.layoutChanged).toBe(false);
    expect(straight.pattern.gridData[SNARE]).toEqual([1, 0, 0, 1, 1, 1, 1, 1, 0, 1, 0, 0]);

    const sevenEight = normalizePattern({ timeSignature: '7/8', measureLength: 14, bars: 1, gridData: {} });
    const clipped = editCell(sevenEight, { bar: 0, cell: 13, trackId: KICK, figure: figure('gallop') });
    expect(clipped.changed).toBe(true);
    if (!clipped.changed) return;
    expect(clipped.pattern.gridData[KICK]).toHaveLength(14);
    expect(clipped.pattern.gridData[KICK].slice(12)).toEqual([1, 0]);
  });

  it('the four tuplet figures fill 3 or 6 cells, the straight ones 4', () => {
    expect(['triplet', 'triplet_rest', 'sextuplet', 'sextuplet_rest'].map(id => [figure(id).name, figure(id).pattern, figure(id).cells])).toEqual([
      ['Triplet', [1, 1, 1], 3], ['Triplet Rest', [0, 0, 0], 3], ['Sextuplet', [1, 1, 1, 1, 1, 1], 6], ['Sextuplet Rest', [0, 0, 0, 0, 0, 0], 6],
    ]);
    for (const id of ['quarter', 'eighths', 'gallop', 'reverse_gallop', 'sixteenths', 'rest']) expect(figure(id).cells).toBe(4);
  });

  it('deep_01 immutable meter, cell, figure, and groove transformations', () => {
    const base = deepFreeze(rockBar());

    // 1. Single-cell toggle is pure and reports layoutChanged: false
    const toggled = editCell(base, { bar: 0, cell: 2, trackId: KICK });
    expect(toggled.changed).toBe(true);
    if (!toggled.changed) return;
    expect(toggled.layoutChanged).toBe(false);
    expect(toggled.pattern.gridData[KICK][2]).toBe(1);
    expect(base.gridData[KICK][2]).toBe(0);

    // 2. Figure stamp onto tuplet beat reports layoutChanged: true without mutating input
    const tuplet = editCell(deepFreeze(toggled.pattern), { bar: 0, cell: 4, trackId: SNARE, figure: figure('triplet') });
    expect(tuplet.changed).toBe(true);
    if (!tuplet.changed) return;
    expect(tuplet.layoutChanged).toBe(true);
    expect(tuplet.pattern.beatCells).toEqual([[4, 3, 4, 4]]);
    expect(toggled.pattern.beatCells).toBeUndefined();

    // 3. Meter resize between /4 keeps surviving beat's tuplet, drops extra bars, rejects > MAX_MEASURE_STEPS, detects unchanged
    expect(MAX_MEASURE_STEPS).toBe(32);
    expect(changeTimeSignature(tuplet.pattern, 4, 4)).toEqual({ status: 'unchanged' });
    expect(changeTimeSignature(tuplet.pattern, 9, 4)).toEqual({ status: 'too-long' });
    expect(changeTimeSignature(tuplet.pattern, 0, 4)).toEqual({ status: 'invalid' });
    const resized54 = changeTimeSignature(deepFreeze(tuplet.pattern), 5, 4);
    expect(resized54.status).toBe('changed');
    if (resized54.status !== 'changed') return;
    expect(resized54.droppedBars).toBe(0);
    expect(resized54.pattern.timeSignature).toBe('5/4');
    expect(resized54.pattern.measureLength).toBe(20);
    expect(resized54.pattern.beatCells).toEqual([[4, 3, 4, 4, 4]]);
    expect(patternCells(resized54.pattern)).toBe(19);

    // Leaving /4 straightens tuplets first and drops beatCells
    const resized68 = changeTimeSignature(deepFreeze(resized54.pattern), 6, 8);
    expect(resized68.status).toBe('changed');
    if (resized68.status !== 'changed') return;
    expect(resized68.pattern.beatCells).toBeUndefined();
    expect(resized68.pattern.measureLength).toBe(12);
    expect(resized68.pattern.gridData[SNARE]).toHaveLength(12);

    // 4. Groove extraction omits Click and preserves tuplet beatCells; applyGroove preserves Click and wraps beats
    const extracted = extractGroove(deepFreeze(tuplet.pattern), 0);
    expect(extracted.gridData[CLICK]).toBeUndefined();
    expect(extracted.beatCells).toEqual([4, 3, 4, 4]);
    expect(extracted.gridData[SNARE].slice(4, 7)).toEqual([1, 1, 1]);

    const appliedOn54 = applyGroove(deepFreeze(normalizePattern({ timeSignature: '5/4', measureLength: 20, bars: 1, gridData: { [CLICK]: [2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] } })), 0, extracted);
    expect(appliedOn54.changed).toBe(true);
    if (!appliedOn54.changed) return;
    expect(appliedOn54.layoutChanged).toBe(true);
    expect(appliedOn54.pattern.beatCells).toEqual([[4, 3, 4, 4, 4]]);
    expect(appliedOn54.pattern.gridData[CLICK][0]).toBe(2); // Click preserved on beat 1
    expect(appliedOn54.pattern.gridData[CLICK][4]).toBe(1); // Click stays on beat 2 start
    expect(appliedOn54.pattern.gridData[SNARE].slice(4, 7)).toEqual([1, 1, 1]);

    // Applying a tuplet groove onto a non-/4 bar straightens it without mutating the groove
    const appliedOn68 = applyGroove(deepFreeze(resized68.pattern), 0, deepFreeze(extracted));
    expect(appliedOn68.changed).toBe(true);
    if (!appliedOn68.changed) return;
    expect(appliedOn68.layoutChanged).toBe(false);
    expect(appliedOn68.pattern.beatCells).toBeUndefined();
    expect(appliedOn68.pattern.gridData[SNARE]).toHaveLength(12);

    // Empty groove beatCells ([]) is treated as straight rather than dividing by zero or wiping hits
    const appliedEmptyBeatCells = applyGroove(deepFreeze(tuplet.pattern), 0, {
      measureLength: 16,
      beatCells: [],
      gridData: { [KICK]: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] },
    });
    expect(appliedEmptyBeatCells.changed).toBe(true);
    if (!appliedEmptyBeatCells.changed) return;
    expect(appliedEmptyBeatCells.layoutChanged).toBe(true);
    expect(appliedEmptyBeatCells.pattern.beatCells).toBeUndefined();
    expect(appliedEmptyBeatCells.pattern.gridData[KICK]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);

    // 5. readBar and locateCell provide consistent read-only geometry with span
    const view = readBar(tuplet.pattern, 0);
    expect(view.hasTuplet).toBe(true);
    expect(view.allowsTuplets).toBe(true);
    expect(view.cellCount).toBe(15);
    expect(view.beatCells).toEqual([4, 3, 4, 4]);
    expect(view.straightBeatCells).toEqual([4, 4, 4, 4]);
    expect(view.cells[4].span[0]).toBeCloseTo(0.25, 12);
    expect(locateCell(tuplet.pattern, 4)?.span).toEqual(view.cells[4].span);
  });

  it('deep_02 keeps 13 tracks aligned and strips all-straight beatCells', () => {
    const checkInvariants = (p: Pattern) => {
      const expected = patternCells(p);
      expect(Object.keys(p.gridData)).toHaveLength(TRACKS.length);
      for (const { id } of TRACKS) expect(p.gridData[id], `track ${id}`).toHaveLength(expected);
      if (p.beatCells) expect(p.beatCells.flat().some(n => n !== 4)).toBe(true);
    };

    // normalizePattern with missing tracks and all-straight beatCells
    const norm = normalizePattern({
      timeSignature: '4/4',
      measureLength: 16,
      bars: 1,
      beatCells: [[4, 4, 4, 4]],
      gridData: { [KICK]: [1, 0, 0, 0] },
    });
    expect(norm.beatCells).toBeUndefined();
    checkInvariants(norm);

    // editCell: add triplet then revert to straight -> strips beatCells and keeps 13 tracks aligned
    const withTriplet = editCell(norm, { bar: 0, cell: 8, trackId: SNARE, figure: figure('triplet') });
    expect(withTriplet.changed).toBe(true);
    if (!withTriplet.changed) return;
    expect(withTriplet.pattern.beatCells).toEqual([[4, 4, 3, 4]]);
    checkInvariants(withTriplet.pattern);

    const backToStraight = editCell(withTriplet.pattern, { bar: 0, cell: 8, trackId: SNARE, figure: figure('quarter') });
    expect(backToStraight.changed).toBe(true);
    if (!backToStraight.changed) return;
    expect(backToStraight.layoutChanged).toBe(true);
    expect(backToStraight.pattern.beatCells).toBeUndefined();
    checkInvariants(backToStraight.pattern);

    // changeTimeSignature truncating away the only tuplet beat strips beatCells
    const trimmed = changeTimeSignature(withTriplet.pattern, 2, 4);
    expect(trimmed.status).toBe('changed');
    if (trimmed.status !== 'changed') return;
    expect(trimmed.pattern.beatCells).toBeUndefined();
    checkInvariants(trimmed.pattern);

    // applyGroove with a straight groove on a tuplet bar strips beatCells
    const straightGroove = { measureLength: 16, gridData: { [KICK]: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0] } };
    const flattened = applyGroove(withTriplet.pattern, 0, straightGroove);
    expect(flattened.changed).toBe(true);
    if (!flattened.changed) return;
    expect(flattened.layoutChanged).toBe(true);
    expect(flattened.pattern.beatCells).toBeUndefined();
    checkInvariants(flattened.pattern);
  });
});
