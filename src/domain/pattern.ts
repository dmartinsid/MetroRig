import {
  MAX_BAR_CELLS,
  MAX_PATTERN_CELLS,
  VALID_TUPLET_CELLS,
  barBeatCells,
  barCells,
  barOffset,
  cellSpan,
  isTupletSignature,
  locateCell,
  patternCells,
  reLayBeat,
  resampleBeat,
  stepUnits,
  straightBeatCells,
  type CellLocation,
  type Layout,
} from './layout';
import { getBeatsPerMeasure, measureLengthFor, timeSignatureOf } from './meter';
import { STEP_ACCENT, STEP_EMPTY, STEP_GHOST, STEP_NORMAL, TRACKS, nextStepValue } from './kit';

export {
  MAX_BAR_CELLS,
  MAX_PATTERN_CELLS,
  isTupletSignature,
  locateCell,
  patternCells,
  stepUnits,
  type CellLocation,
  type Layout,
};

export const MAX_MEASURE_STEPS = 32;

// Rhythmic figures one quarter note long, stamped onto the grid in one click. cells: the beat's cells the figure fills
export const FIGURES = [
  { id: 'quarter', name: 'Quarter', pattern: [1, 0, 0, 0], cells: 4 },
  { id: 'eighths', name: 'Eighths', pattern: [1, 0, 1, 0], cells: 4 },
  { id: 'gallop', name: 'Gallop', pattern: [1, 0, 1, 1], cells: 4 },
  { id: 'reverse_gallop', name: 'Rev. Gallop', pattern: [1, 1, 0, 1], cells: 4 },
  { id: 'sixteenths', name: '16ths', pattern: [1, 1, 1, 1], cells: 4 },
  { id: 'rest', name: 'Rest', pattern: [0, 0, 0, 0], cells: 4 },
  { id: 'triplet', name: 'Triplet', pattern: [1, 1, 1], cells: 3 },
  { id: 'triplet_rest', name: 'Triplet Rest', pattern: [0, 0, 0], cells: 3 },
  { id: 'sextuplet', name: 'Sextuplet', pattern: [1, 1, 1, 1, 1, 1], cells: 6 },
  { id: 'sextuplet_rest', name: 'Sextuplet Rest', pattern: [0, 0, 0, 0, 0, 0], cells: 6 },
];

export type Figure = (typeof FIGURES)[number];

export interface Pattern {
  timeSignature: string;
  measureLength: number;
  bars: 1 | 4;
  beatCells?: number[][];
  gridData: Record<number, number[]>;
}

export interface PatternInput {
  readonly timeSignature?: string;
  readonly measureLength?: number;
  readonly bars?: number;
  readonly beatCells?: unknown;
  readonly gridData?: Readonly<Record<number, readonly number[]>>;
}

export interface GroovePattern {
  readonly measureLength: number;
  readonly gridData: Readonly<Record<number, readonly number[]>>;
  readonly beatCells?: readonly number[];
}

export interface CellEdit {
  readonly bar: number;
  readonly cell: number;
  readonly trackId: number;
  readonly figure?: { readonly pattern: readonly number[]; readonly cells: number } | null;
}

export type EditOutcome =
  | { readonly changed: true; readonly pattern: Pattern; readonly layoutChanged: boolean }
  | { readonly changed: false; readonly reason: 'unsupported-tuplet' | 'out-of-range' };

export type TimeSignatureOutcome =
  | { readonly status: 'changed'; readonly pattern: Pattern; readonly layoutChanged: boolean; readonly droppedBars: number }
  | { readonly status: 'too-long' | 'unchanged' | 'invalid' };

export type GrooveOutcome =
  | { readonly changed: true; readonly pattern: Pattern; readonly layoutChanged: boolean }
  | { readonly changed: false; readonly reason: 'out-of-range' };

export interface BarBeatView {
  readonly beat: number;
  readonly cells: number;
  readonly straightCells: number;
  readonly isTuplet: boolean;
  readonly startCell: number;
}

export interface BarCellView {
  readonly inBar: number;
  readonly patternCell: number;
  readonly beat: number;
  readonly index: number;
  readonly cells: number;
  readonly isBeatStart: boolean;
  readonly isTuplet: boolean;
  readonly span: readonly [number, number];
}

export interface BarView {
  readonly bar: number;
  readonly offset: number;
  readonly cellCount: number;
  readonly hasTuplet: boolean;
  readonly allowsTuplets: boolean;
  readonly beatCells: readonly number[];
  readonly straightBeatCells: readonly number[];
  readonly beats: readonly BarBeatView[];
  readonly cells: readonly BarCellView[];
  readonly tracks: Readonly<Record<number, readonly number[]>>;
}

export function barCount(pattern: { readonly bars?: number }): number {
  return pattern.bars ?? 1;
}

function isStepValue(value: number): boolean {
  return value === STEP_EMPTY || value === STEP_NORMAL || value === STEP_ACCENT || value === STEP_GHOST;
}

function sanitizeStep(value: number | undefined): number {
  if (value === undefined) return STEP_EMPTY;
  return isStepValue(value) ? value : STEP_NORMAL;
}

function buildPattern(
  timeSignature: string,
  measureLength: number,
  bars: 1 | 4,
  beatCells: number[][] | undefined,
  gridData: Record<number, number[]>,
): Pattern {
  const canonical = beatCells && !beatCells.every(row => row.every(n => n === 4)) ? beatCells : undefined;
  return {
    timeSignature,
    measureLength,
    bars,
    ...(canonical ? { beatCells: canonical.map(row => [...row]) } : {}),
    gridData,
  };
}

// Purely normalizes any raw or stored pattern: validates layout and bar count, strips all-straight beatCells,
// hydrates all 13 tracks to exact patternCells length, and sanitizes step values. Never mutates input.
export function normalizePattern(input: PatternInput): Pattern {
  const measureLength = input.measureLength || 16;
  const timeSignature = timeSignatureOf({ timeSignature: input.timeSignature, measureLength });
  const rawBars = input.bars ?? 1;
  const rawGrid = input.gridData ?? {};

  let bars: 1 | 4 = rawBars === 4 ? 4 : 1;
  let beatCells: number[][] | undefined;
  let validLayout = true;

  if (input.beatCells !== undefined) {
    const beats = getBeatsPerMeasure(timeSignature, measureLength);
    const candidate = input.beatCells;
    const isValid = isTupletSignature(timeSignature)
      && Array.isArray(candidate)
      && candidate.length === rawBars
      && candidate.every(row =>
        Array.isArray(row)
        && row.length === beats
        && row.every(cells => typeof cells === 'number' && VALID_TUPLET_CELLS.has(cells))
        && row.reduce((sum, cells) => sum + cells, 0) <= MAX_BAR_CELLS,
      );
    if (isValid) {
      const cloned = (candidate as number[][]).map(row => [...row]);
      beatCells = cloned.every(row => row.every(n => n === 4)) ? undefined : cloned;
    } else {
      validLayout = false;
      bars = 1;
      beatCells = undefined;
    }
  }

  if (validLayout && input.bars !== undefined) {
    const layout: Layout = { timeSignature, measureLength, bars, ...(beatCells ? { beatCells } : {}) };
    const expected = patternCells(layout);
    const fits = (rawBars === 1 || rawBars === 4) && Object.values(rawGrid).every(steps => steps.length === expected);
    if (!fits) {
      bars = 1;
      const first = beatCells?.[0];
      beatCells = first && !first.every(n => n === 4) ? [[...first]] : undefined;
    }
  }

  const finalLayout: Layout = { timeSignature, measureLength, bars, ...(beatCells ? { beatCells } : {}) };
  const length = patternCells(finalLayout);
  const gridData: Record<number, number[]> = {};
  for (const { id } of TRACKS) {
    const src = rawGrid[id];
    gridData[id] = Array.from({ length }, (_, i) => (src && i < src.length ? sanitizeStep(src[i]) : STEP_EMPTY));
  }

  return buildPattern(timeSignature, measureLength, bars, beatCells, gridData);
}

// Purely toggles one cell or stamps a rhythmic figure over the cell's beat on one track.
// Re-lays the beat across all 13 tracks in /4 when the figure's cell count differs. Never mutates input.
export function editCell(input: PatternInput, edit: CellEdit): EditOutcome {
  const base = normalizePattern(input);
  if (edit.bar < 0 || edit.bar >= base.bars) return { changed: false, reason: 'out-of-range' };
  const beats = barBeatCells(base, edit.bar);
  const cellsInBar = beats.reduce((sum, n) => sum + n, 0);
  if (edit.cell < 0 || edit.cell >= cellsInBar) return { changed: false, reason: 'out-of-range' };
  if (!(edit.trackId in base.gridData)) return { changed: false, reason: 'out-of-range' };

  const { figure } = edit;
  if (!figure) {
    const absCell = barOffset(base, edit.bar) + edit.cell;
    base.gridData[edit.trackId][absCell] = nextStepValue(edit.trackId, base.gridData[edit.trackId][absCell]);
    return { changed: true, pattern: base, layoutChanged: false };
  }

  if (!isTupletSignature(base.timeSignature)) {
    if (figure.cells !== 4) return { changed: false, reason: 'unsupported-tuplet' };
    const offset = barOffset(base, edit.bar);
    const start = edit.cell - (edit.cell % figure.pattern.length);
    figure.pattern.forEach((value, i) => {
      if (start + i < base.measureLength) base.gridData[edit.trackId][offset + start + i] = sanitizeStep(value);
    });
    return { changed: true, pattern: base, layoutChanged: false };
  }

  let beat = 0;
  let beatStart = 0;
  while (beat < beats.length - 1 && edit.cell >= beatStart + beats[beat]) {
    beatStart += beats[beat++];
  }

  const relaid = reLayBeat(base, edit.bar, beat, figure.cells);
  const next = buildPattern(base.timeSignature, base.measureLength, base.bars, relaid.beatCells, relaid.gridData);
  const offset = barOffset(next, edit.bar) + beatStart;
  figure.pattern.forEach((value, i) => {
    next.gridData[edit.trackId][offset + i] = sanitizeStep(value);
  });
  return { changed: true, pattern: next, layoutChanged: relaid.changed };
}

// Purely resizes a pattern to a new time signature, keeping bar 1 and dropping extra bars.
// Between /4 signatures surviving beats keep their tuplet layout; elsewhere tuplets straighten first.
export function changeTimeSignature(input: PatternInput, numerator: number, denominator: number): TimeSignatureOutcome {
  if (!Number.isInteger(numerator) || numerator < 1 || ![4, 8, 16].includes(denominator)) {
    return { status: 'invalid' };
  }
  const measureLength = measureLengthFor(numerator, denominator);
  if (measureLength > MAX_MEASURE_STEPS) return { status: 'too-long' };

  const base = normalizePattern(input);
  const sigStr = `${numerator}/${denominator}`;
  if (sigStr === base.timeSignature) return { status: 'unchanged' };

  const droppedBars = base.bars - 1;
  const oldSignature = base.timeSignature;
  const oldBeats = barBeatCells(base, 0);
  const oldLength = base.measureLength;

  if (isTupletSignature(oldSignature) && isTupletSignature(sigStr)) {
    const kept = oldBeats.slice(0, numerator);
    const beats = [...kept, ...new Array(numerator - kept.length).fill(4)];
    const keptCells = kept.reduce((sum, cells) => sum + cells, 0);
    const cells = beats.reduce((sum, n) => sum + n, 0);
    const gridData: Record<number, number[]> = {};
    for (const { id: trackId } of TRACKS) {
      const steps = base.gridData[trackId].slice(0, keptCells);
      gridData[trackId] = Array.from({ length: cells }, (_, cell) => steps[cell] ?? STEP_EMPTY);
    }
    const pattern = buildPattern(sigStr, measureLength, 1, [beats], gridData);
    return { status: 'changed', pattern, layoutChanged: true, droppedBars };
  }

  let working = base;
  if (isTupletSignature(oldSignature) && !isTupletSignature(sigStr)) {
    for (let beat = 0; beat < oldBeats.length; beat++) {
      if (oldBeats[beat] !== 4) {
        const relaid = reLayBeat(working, 0, beat, 4);
        working = buildPattern(working.timeSignature, working.measureLength, working.bars, relaid.beatCells, relaid.gridData);
      }
    }
  }

  const gridData: Record<number, number[]> = {};
  for (const { id: trackId } of TRACKS) {
    const bar0 = working.gridData[trackId].slice(0, oldLength);
    gridData[trackId] = Array.from({ length: measureLength }, (_, step) => bar0[step] ?? STEP_EMPTY);
  }
  const pattern = buildPattern(sigStr, measureLength, 1, undefined, gridData);
  return { status: 'changed', pattern, layoutChanged: true, droppedBars };
}

// Purely applies a groove's drum tracks onto one bar of a pattern, preserving the Click track (track 0).
// In /4, beat n takes groove beat n mod B; elsewhere a tuplet groove straightens via resampleBeat first.
export function applyGroove(input: PatternInput, bar: number, groove: GroovePattern): GrooveOutcome {
  const base = normalizePattern(input);
  if (bar < 0 || bar >= base.bars) return { changed: false, reason: 'out-of-range' };

  const beats = barBeatCells(base, bar);
  const tuplets = isTupletSignature(base.timeSignature);
  const grooveLength = groove.measureLength || 16;
  const grooveBeatCells = groove.beatCells;

  let sourceTracks: Readonly<Record<number, readonly number[]>> = groove.gridData;
  if (grooveBeatCells && !tuplets) {
    const flattened: Record<number, number[]> = {};
    for (const { id: trackId } of TRACKS.slice(1)) {
      const src = groove.gridData[trackId] ?? [];
      const steps: number[] = [];
      let pos = 0;
      for (const cells of grooveBeatCells) {
        steps.push(...resampleBeat(src.slice(pos, pos + cells), cells, 4));
        pos += cells;
      }
      flattened[trackId] = steps;
    }
    sourceTracks = flattened;
  }

  const grooveBeats = grooveBeatCells && tuplets ? grooveBeatCells : null;
  let working = base;
  let layoutChanged = false;
  if (tuplets) {
    for (let n = 0; n < beats.length; n++) {
      const target = grooveBeats ? grooveBeats[n % grooveBeats.length] : 4;
      const relaid = reLayBeat(working, bar, n, target);
      if (relaid.changed) {
        layoutChanged = true;
        working = buildPattern(working.timeSignature, working.measureLength, working.bars, relaid.beatCells, relaid.gridData);
      }
    }
  }

  const grooveStarts = grooveBeats?.map((_, n) => grooveBeats.slice(0, n).reduce((sum, cells) => sum + cells, 0));
  const sources = grooveBeats
    ? barBeatCells(working, bar).flatMap((cells, n) => Array.from({ length: cells }, (_, k) => grooveStarts![n % grooveBeats.length] + k))
    : Array.from({ length: barCells(working, bar) }, (_, i) => i % grooveLength);

  const start = barOffset(working, bar);
  for (const { id: trackId } of TRACKS.slice(1)) {
    const srcPattern = sourceTracks[trackId] ?? [];
    sources.forEach((from, i) => {
      working.gridData[trackId][start + i] = sanitizeStep(srcPattern[from]);
    });
  }

  return { changed: true, pattern: working, layoutChanged };
}

// Purely extracts the drum tracks (excluding Click) and optional tuplet beatCells of one bar as a groove.
export function extractGroove(input: PatternInput, bar: number): GroovePattern {
  const base = normalizePattern(input);
  const targetBar = bar >= 0 && bar < base.bars ? bar : 0;
  const start = barOffset(base, targetBar);
  const cells = barCells(base, targetBar);
  const gridData: Record<number, number[]> = {};
  for (const { id: trackId } of TRACKS.slice(1)) {
    gridData[trackId] = base.gridData[trackId].slice(start, start + cells);
  }
  const barBeats = base.beatCells?.[targetBar];
  return {
    measureLength: base.measureLength,
    gridData,
    ...(barBeats?.some(n => n !== 4) ? { beatCells: [...barBeats] } : {}),
  };
}

// Pure read-only view of one bar's geometry, beat cells, fractional spans, and 13 track slices.
export function readBar(input: PatternInput, bar: number): BarView {
  const measureLength = input.measureLength || 16;
  const timeSignature = timeSignatureOf({ timeSignature: input.timeSignature, measureLength });
  const bars = barCount(input);
  const targetBar = bar >= 0 && bar < bars ? bar : 0;
  const layout: Layout = {
    timeSignature,
    measureLength,
    bars,
    ...(Array.isArray(input.beatCells) ? { beatCells: input.beatCells as readonly (readonly number[])[] } : {}),
  };

  const allowsTuplets = isTupletSignature(timeSignature);
  const beatCells = barBeatCells(layout, targetBar);
  const straight = straightBeatCells(layout);
  const hasTuplet = beatCells.some((cells, b) => cells !== straight[b]);
  const offset = barOffset(layout, targetBar);
  const cellCount = beatCells.reduce((sum, n) => sum + n, 0);

  const beats: BarBeatView[] = [];
  const cells: BarCellView[] = [];
  let inBar = 0;
  for (let beat = 0; beat < beatCells.length; beat++) {
    const count = beatCells[beat];
    const isTuplet = count !== straight[beat];
    beats.push({ beat, cells: count, straightCells: straight[beat], isTuplet, startCell: inBar });
    for (let index = 0; index < count; index++) {
      cells.push({
        inBar,
        patternCell: offset + inBar,
        beat,
        index,
        cells: count,
        isBeatStart: index === 0,
        isTuplet,
        span: cellSpan(layout, targetBar, inBar),
      });
      inBar++;
    }
  }

  const rawGrid = input.gridData ?? {};
  const tracks: Record<number, number[]> = {};
  for (const { id } of TRACKS) {
    const src = rawGrid[id];
    tracks[id] = Array.from({ length: cellCount }, (_, i) => src?.[offset + i] ?? STEP_EMPTY);
  }

  return {
    bar: targetBar,
    offset,
    cellCount,
    hasTuplet,
    allowsTuplets,
    beatCells,
    straightBeatCells: straight,
    beats,
    cells,
    tracks,
  };
}

// Temporary mutable bridge for Session until T3 switches Session.editStep directly to editCell
export function applyFigureAt(
  p: { timeSignature: string; measureLength: number; bars?: number; beatCells?: number[][]; gridData: Record<number, number[]> },
  trackId: number,
  bar: number,
  cell: number,
  figure: { pattern: number[]; cells: number },
): void {
  const outcome = editCell(p, { bar, cell, trackId, figure });
  if (!outcome.changed) return;
  p.gridData = outcome.pattern.gridData;
  if (outcome.pattern.beatCells) p.beatCells = outcome.pattern.beatCells;
  else delete p.beatCells;
}
