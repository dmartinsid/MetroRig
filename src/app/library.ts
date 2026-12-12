import { FACTORY_GROOVES, FACTORY_PRESETS, GENRE_PRESETS, SIGNATURE_PRESETS, SPEED_TRAINER_PRESETS } from '../data/factory';
import type { CustomGroove, Preset } from '../domain/preset';
import { SONGS, type Song } from '../domain/songs';
import type { CatalogItem } from './ports';

export type SourceKind = 'factory' | 'song' | 'user';

// A selector value names where a preset or groove comes from: `factory:<id>`, `song:<id>` or `user:<id>`
export type Source = { kind: SourceKind; id: string } | null;

export interface UserPresetItem extends CatalogItem {
  readonly preset: Preset;
}

export interface UserGrooveItem extends CatalogItem {
  readonly groove: CustomGroove;
}

export interface Catalog {
  readonly signaturePresets: readonly CatalogItem[];
  readonly genrePresets: readonly CatalogItem[];
  readonly songs: readonly CatalogItem[];
  readonly trainerPresets: readonly CatalogItem[];
  readonly factoryGrooves: readonly CatalogItem[];
  userPresets(): Promise<UserPresetItem[]>;
  userGrooves(): Promise<UserGrooveItem[]>;
}

export function sourceValue(kind: SourceKind, id: string): string {
  return `${kind}:${id}`;
}

export function parseSource(value: string): Source {
  for (const kind of ['factory', 'song', 'user'] as const) {
    if (value.startsWith(`${kind}:`)) return { kind, id: value.replace(`${kind}:`, '') };
  }
  return null;
}

export const STATIC_CATALOG = {
  signaturePresets: SIGNATURE_PRESETS.map(p => ({ value: sourceValue('factory', p.id), label: p.name })),
  genrePresets: GENRE_PRESETS.map(p => ({ value: sourceValue('factory', p.id), label: p.name })),
  songs: SONGS.map(s => ({ value: sourceValue('song', s.id), label: s.title })),
  trainerPresets: SPEED_TRAINER_PRESETS.map(p => ({ value: sourceValue('factory', p.id), label: p.name })),
  factoryGrooves: FACTORY_GROOVES.map(g => ({ value: sourceValue('factory', g.id), label: g.name })),
} as const;

export function factoryPreset(id: string): Preset | undefined {
  return [...FACTORY_PRESETS, ...SPEED_TRAINER_PRESETS].find(p => p.id === id);
}

export function song(id: string): Song | undefined {
  return SONGS.find(s => s.id === id);
}

export function factoryGroove(id: string): { length: number; tracks: Record<number, number[]> } | undefined {
  return FACTORY_GROOVES.find(fg => fg.id === id);
}
