import { normalizePattern, patternCells } from './pattern';

export interface Preset {
  id: string;
  name: string;
  bpm: number;
  timeSignature: string;
  measureLength: number; // The steps of one bar, up to 32
  bars?: number; // 1 when absent
  beatCells?: number[][]; // Per bar, per beat: 4, 3 or 6 cells in /4 (AD-029). Absent: every beat straight
  gridData: Record<number, number[]>; // trackId -> one list of every bar's cells
  trainerSettings: {
    enabled: boolean;
    startBpm: number;
    targetBpm: number;
    increment: number;
    stepType: 'measures' | 'seconds';
    stepValue: number;
    curve: 'stepped' | 'smooth';
  };
}

// What IndexedDB may still return for presets saved before swing was removed
export type StoredPreset = Preset & { swing?: number };

export type TrainerSettings = Preset['trainerSettings'];

export type ViewMode = 'editor' | 'stadium' | 'grooves' | 'improv';

export interface PracticeLog {
  id?: number;
  date: string;
  durationSeconds: number;
  startBpm: number;
  maxBpm: number;
}

export interface CustomGroove {
  id: string;
  name: string;
  gridData: Record<number, number[]>; // the drum tracks, without Click
  measureLength: number;
  beatCells?: number[]; // One bar's cells per beat. Absent: every beat straight
}

// Drops stored swing, normalizes layout/bars/kit via Pattern, and moves legacy 12-step 12/8 presets onto the 24-step grid
export function normalizePreset(preset: StoredPreset): Preset {
  const { swing: _swing, beatCells: _beatCells, ...stored } = structuredClone(preset);
  const normalized = normalizePattern(preset);
  if (normalized.timeSignature !== '12/8' || normalized.measureLength !== 12) {
    return { ...stored, ...normalized };
  }

  const length = patternCells(normalized);
  const gridData: Record<number, number[]> = {};
  for (const [trackId, steps] of Object.entries(normalized.gridData)) {
    const expanded = new Array(length * 2).fill(0);
    for (let step = 0; step < length; step++) expanded[step * 2] = steps[step] ?? 0;
    gridData[Number(trackId)] = expanded;
  }
  return { ...stored, ...normalized, measureLength: 24, gridData, bpm: Math.min(240, Math.round(stored.bpm * 1.5)) };
}

// Presets saved before the expanded kit lack the new tracks, and a stored step can hold anything
export function completeKit(preset: Preset): Preset {
  const { beatCells: _beatCells, ...rest } = structuredClone(preset);
  return { ...rest, ...normalizePattern(preset) };
}

// The tempo a preset plays its first hit at
export function startBpmFor(preset: Preset): number {
  return preset.trainerSettings.enabled ? preset.trainerSettings.startBpm : preset.bpm;
}
