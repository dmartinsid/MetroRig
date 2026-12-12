import { getBeatForStep, getBeatsPerMeasure } from './meter';

// A pattern's bar layout (AD-029): measureLength counts a bar's straight sixteenths, and beatCells,
// when present, holds each bar's cells per beat: 4 straight, 3 triplet or 6 sextuplet, in /4 only
export type Layout = {
  readonly timeSignature: string;
  readonly measureLength: number;
  readonly bars?: number;
  readonly beatCells?: readonly (readonly number[])[];
};

export interface CellLocation {
  readonly bar: number;
  readonly beat: number;
  readonly index: number;
  readonly cells: number;
  readonly inBar: number;
  readonly span: readonly [number, number];
}

export interface ReLayResult {
  readonly changed: boolean;
  readonly beatCells?: number[][];
  readonly gridData: Record<number, number[]>;
}

export const MAX_BAR_CELLS = 48;
export const MAX_PATTERN_CELLS = 192;
export const VALID_TUPLET_CELLS = new Set([3, 4, 6]);

const STRAIGHT_UNITS = 12; // A cell's length in twelfths of a sixteenth: a straight cell is one sixteenth

// Tuplets fill one quarter note, so only /4 signatures hold them
export function isTupletSignature(timeSignature: string | undefined): boolean {
  return timeSignature?.split('/')[1] === '4';
}

function barsOf(p: Layout): number {
  return p.bars ?? 1;
}

// The cells of each beat when every beat is straight: a beat holds the sixteenths that fall in it
export function straightBeatCells(p: Layout): number[] {
  const beats = getBeatsPerMeasure(p.timeSignature, p.measureLength);
  const cells = new Array(beats).fill(0);
  for (let step = 0; step < p.measureLength; step++) cells[getBeatForStep(step, p.measureLength, beats)]++;
  return cells;
}

export function barBeatCells(p: Layout, bar: number): number[] {
  const stored = p.beatCells?.[bar];
  return stored && isTupletSignature(p.timeSignature) ? [...stored] : straightBeatCells(p);
}

// Normalizes beatCells for a layout: returns undefined for non-/4 signatures or when every beat is straight
export function canonicalBeatCells(p: Layout, candidate?: readonly (readonly number[])[]): number[][] | undefined {
  if (!isTupletSignature(p.timeSignature)) return undefined;
  const straight = straightBeatCells(p);
  const bars = barsOf(p);
  const source = candidate ?? p.beatCells;
  if (!source) return undefined;
  const rows = Array.from({ length: bars }, (_, b) => {
    const row = source[b];
    if (!row || row.length !== straight.length) return [...straight];
    return row.map((cells, i) => (VALID_TUPLET_CELLS.has(cells) ? cells : straight[i]));
  });
  return rows.every(row => row.every(n => n === 4)) ? undefined : rows;
}

export function barCells(p: Layout, bar: number): number {
  return barBeatCells(p, bar).reduce((sum, cells) => sum + cells, 0);
}

// The pattern cell where a bar starts
export function barOffset(p: Layout, bar: number): number {
  let offset = 0;
  for (let b = 0; b < bar; b++) offset += barCells(p, b);
  return offset;
}

export function patternCells(p: Layout): number {
  return barOffset(p, barsOf(p));
}

// A pattern cell's bar, beat, place in its beat, its beat's cell count, place in the bar, and fractional bar span
export function locateCell(p: Layout, cell: number): CellLocation | null {
  if (cell < 0) return null;
  const straight = straightBeatCells(p);
  const total = p.measureLength * STRAIGHT_UNITS;
  let start = 0;
  for (let bar = 0; bar < barsOf(p); bar++) {
    const inBar = cell - start;
    const beats = barBeatCells(p, bar);
    const length = beats.reduce((sum, cells) => sum + cells, 0);
    if (inBar < length) {
      let index = inBar;
      let beatUnitStart = 0;
      for (let beat = 0; beat < beats.length; beat++) {
        const beatCount = beats[beat];
        const cellUnits = beatCount === straight[beat] ? STRAIGHT_UNITS : (STRAIGHT_UNITS * straight[beat]) / beatCount;
        if (index < beatCount) {
          const unitStart = beatUnitStart + index * cellUnits;
          return {
            bar,
            beat,
            index,
            cells: beatCount,
            inBar,
            span: [unitStart / total, (unitStart + cellUnits) / total] as const,
          };
        }
        index -= beatCount;
        beatUnitStart += beatCount * cellUnits;
      }
    }
    start += length;
  }
  return null;
}

// Each cell of a bar in twelfths of a sixteenth: a straight beat's cells are sixteenths, a /4 tuplet beat
// shares the quarter's 48 twelfths among its cells
function barUnits(p: Layout, bar: number): number[] {
  const straight = straightBeatCells(p);
  return barBeatCells(p, bar).flatMap((cells, beat) =>
    new Array(cells).fill(cells === straight[beat] ? STRAIGHT_UNITS : (STRAIGHT_UNITS * straight[beat]) / cells));
}

// Where a cell starts and ends, as fractions of its bar
export function cellSpan(p: Layout, bar: number, inBar: number): [number, number] {
  const units = barUnits(p, bar);
  const total = p.measureLength * STRAIGHT_UNITS;
  const start = units.slice(0, inBar).reduce((sum, u) => sum + u, 0);
  return [start / total, (start + units[inBar]) / total];
}

// Every cell's length for the engine: 12 straight, 16 triplet, 8 sextuplet
export function stepUnits(p: Layout): Uint8Array {
  return Uint8Array.from(Array.from({ length: barsOf(p) }, (_, bar) => barUnits(p, bar)).flat());
}

const STRENGTH: Record<number, number> = { 0: 0, 3: 1, 1: 2, 2: 3 }; // Empty < ghost < normal < accent

// The new cell whose start lies nearest old cell k's, the earlier on a tie: of n cells, cell k starts at k/n of the beat
function nearestCell(k: number, from: number, to: number): number {
  let best = 0;
  for (let j = 1; j < to; j++) {
    if (Math.abs(j * from - k * to) < Math.abs(best * from - k * to)) best = j;
  }
  return best;
}

// Purely resamples one beat's cell slice from `from` cells to `to` cells: each hit moves to the nearest
// new cell (earlier on a tie) and clashes keep the stronger hit.
export function resampleBeat(beatSteps: readonly number[], from: number, to: number): number[] {
  if (from === to) return [...beatSteps.slice(0, from)];
  const moved = new Array<number>(to).fill(0);
  for (let k = 0; k < from; k++) {
    const value = beatSteps[k] ?? 0;
    const j = nearestCell(k, from, to);
    if ((STRENGTH[value] ?? 0) > STRENGTH[moved[j]]) moved[j] = value;
  }
  return moved;
}

// Purely re-lays one beat of one bar as `cells` on every track without mutating the input.
// Returns the updated canonical beatCells (omitted when all beats are straight) and new gridData.
export function reLayBeat(
  p: Layout & { readonly gridData: Readonly<Record<number, readonly number[]>> },
  bar: number,
  beat: number,
  cells: number,
): ReLayResult {
  const cloneGrid = (): Record<number, number[]> => {
    const copy: Record<number, number[]> = {};
    for (const [trackId, steps] of Object.entries(p.gridData)) copy[Number(trackId)] = [...steps];
    return copy;
  };
  if (!isTupletSignature(p.timeSignature) || !VALID_TUPLET_CELLS.has(cells)) {
    return { changed: false, beatCells: canonicalBeatCells(p), gridData: cloneGrid() };
  }
  const beats = barBeatCells(p, bar);
  const from = beats[beat];
  if (from === undefined || from === cells) {
    return { changed: false, beatCells: canonicalBeatCells(p), gridData: cloneGrid() };
  }

  const start = barOffset(p, bar) + beats.slice(0, beat).reduce((sum, n) => sum + n, 0);
  const gridData: Record<number, number[]> = {};
  for (const [trackId, steps] of Object.entries(p.gridData)) {
    const moved = resampleBeat(steps.slice(start, start + from), from, cells);
    gridData[Number(trackId)] = [...steps.slice(0, start), ...moved, ...steps.slice(start + from)];
  }

  const layout = Array.from({ length: barsOf(p) }, (_, b) => barBeatCells(p, b));
  layout[bar][beat] = cells;
  return { changed: true, beatCells: canonicalBeatCells(p, layout), gridData };
}

// Mutable bridge kept only until T2/T3 migrate remaining callers to the deep immutable Pattern module
export function setBeatCells(p: { timeSignature: string; measureLength: number; bars?: number; beatCells?: number[][]; gridData: Record<number, number[]> }, bar: number, beat: number, cells: number): void {
  const result = reLayBeat(p, bar, beat, cells);
  if (!result.changed) return;
  for (const [trackId, steps] of Object.entries(result.gridData)) p.gridData[Number(trackId)] = steps;
  if (result.beatCells) p.beatCells = result.beatCells;
  else delete p.beatCells;
}
