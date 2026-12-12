import { describe, it, expect } from 'vitest';
import { applyGroove, barCount, changeTimeSignature, locateCell, normalizePattern, patternCells, readBar } from '../src/domain/pattern';

describe('Bars', () => {
  it('a pattern with no bar count holds 1 bar', () => {
    expect(barCount({ measureLength: 16 })).toBe(1);
    expect(patternCells({ timeSignature: '3/4', measureLength: 12 })).toBe(12);
  });

  it('a pattern of 4 bars holds 4 times its bar', () => {
    expect(barCount({ measureLength: 16, bars: 4 })).toBe(4);
    expect(patternCells({ timeSignature: '4/4', measureLength: 16, bars: 4 })).toBe(64);
    expect(patternCells({ timeSignature: '3/4', measureLength: 12, bars: 4 })).toBe(48);
  });

  it('places every bar boundary through locateCell', () => {
    const fourBars = { timeSignature: '4/4', measureLength: 16, bars: 4 };
    for (const [step, bar, inBar] of [[0, 0, 0], [15, 0, 15], [16, 1, 0], [31, 1, 15], [32, 2, 0], [48, 3, 0], [63, 3, 15]]) {
      const loc = locateCell(fourBars, step);
      expect(loc?.bar).toBe(bar);
      expect(loc?.inBar).toBe(inBar);
    }
    expect(locateCell(fourBars, 64)).toBeNull();
  });

  it('reads each bar of a pattern via readBar', () => {
    const steps = Array.from({ length: 16 }, (_, step) => step % 4);
    const pattern = normalizePattern({ timeSignature: '1/4', measureLength: 4, bars: 4, gridData: { 1: steps } });
    expect(readBar(pattern, 0).tracks[1]).toEqual([0, 1, 2, 3]);
    expect(readBar(pattern, 3).tracks[1]).toEqual([0, 1, 2, 3]);
    expect(readBar(pattern, 2).offset).toBe(8);
  });

  it('resizes bar 1 cleanly when changing time signature, cutting or padding with rests', () => {
    const pattern = normalizePattern({
      timeSignature: '4/4',
      measureLength: 16,
      bars: 4,
      gridData: { 1: [1, 2, 3, 1, 2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, ...new Array(48).fill(1)] },
    });

    const shorter = changeTimeSignature(pattern, 2, 8);
    expect(shorter.status).toBe('changed');
    if (shorter.status === 'changed') {
      expect(shorter.droppedBars).toBe(3);
      expect(shorter.pattern.gridData[1]).toEqual([1, 2, 3, 1]);
    }

    const longer = changeTimeSignature(pattern, 5, 4);
    expect(longer.status).toBe('changed');
    if (longer.status === 'changed') {
      expect(longer.pattern.gridData[1]).toHaveLength(20);
      expect(longer.pattern.gridData[1].slice(0, 5)).toEqual([1, 2, 3, 1, 2]);
      expect(longer.pattern.gridData[1].slice(16)).toEqual([0, 0, 0, 0]);
    }
  });

  it('writes one bar via applyGroove and leaves the other bars untouched', () => {
    const pattern = normalizePattern({
      timeSignature: '1/4',
      measureLength: 4,
      bars: 4,
      gridData: { 1: new Array(16).fill(0) },
    });
    const outcome = applyGroove(pattern, 2, { measureLength: 4, gridData: { 1: [1, 2, 3, 1] } });
    expect(outcome.changed).toBe(true);
    if (outcome.changed) {
      expect(outcome.pattern.gridData[1]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 1, 0, 0, 0, 0]);
    }

    // A bar written with a shorter groove pads missing trailing cells with rests
    const padded = applyGroove(
      normalizePattern({ timeSignature: '1/4', measureLength: 4, bars: 4, gridData: { 1: new Array(16).fill(1) } }),
      1,
      { measureLength: 4, gridData: { 1: [2] } },
    );
    expect(padded.changed).toBe(true);
    if (padded.changed) {
      expect(padded.pattern.gridData[1].slice(0, 8)).toEqual([1, 1, 1, 1, 2, 0, 0, 0]);
    }
  });
});
