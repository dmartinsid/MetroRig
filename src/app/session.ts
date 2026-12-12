import { withBase } from '../domain/assets';
import { timeSignatureOf } from '../domain/meter';
import { createTrackMix, toggleMute, toggleSolo, type TrackMix } from '../domain/mix';
import {
  FIGURES,
  applyGroove as applyGroovePattern,
  barCount,
  changeTimeSignature,
  editCell,
  extractGroove,
  locateCell,
  normalizePattern,
  type GroovePattern,
  type Pattern,
} from '../domain/pattern';
import { completeKit, normalizePreset, startBpmFor, type CustomGroove, type Preset, type StoredPreset, type TrainerSettings, type ViewMode } from '../domain/preset';
import { songToPreset, type Song } from '../domain/songs';
import { steppedBpm, tempoKeyStep, typesText, type KeyTarget, type TempoStep } from '../domain/tempo';
import { FACTORY_GROOVES, FACTORY_PRESETS, GENRE_PRESETS, SIGNATURE_PRESETS, SPEED_TRAINER_PRESETS } from '../data/factory';
import type { TickDetail } from '../audio/MetronomeNode';
import { VisualScheduler } from '../audio/visualSync';
import type { Database } from '../storage/database';
import { Improv } from './improv';
import { STATIC_CATALOG, factoryGroove, factoryPreset, parseSource, song as findSong, sourceValue, type Catalog } from './library';
import type { Dialogs, EnginePort, Preferences, SessionChange } from './ports';
import { Transport } from './transport';

export type Figure = typeof FIGURES[number];

// The Trainer form's fields as the user typed them: the Stadium prints this text, not the numbers
export interface TrainerFields {
  enabled: boolean;
  startBpm: string;
  targetBpm: string;
  increment: string;
  stepType: string;
  stepValue: string;
}

export function trainerFieldsOf(ts: TrainerSettings): TrainerFields {
  return {
    enabled: ts.enabled,
    startBpm: String(ts.startBpm),
    targetBpm: String(ts.targetBpm),
    increment: String(ts.increment),
    stepType: ts.stepType,
    stepValue: String(ts.stepValue),
  };
}

export type TimeSignatureResult = 'changed' | 'too-long' | 'declined' | 'unchanged';

export interface SessionOptions {
  engine: EnginePort;
  database: Database;
  prefs: Preferences;
  dialogs: Dialogs;
  wasmUrl: string; // From the site root, placed under assetBase
  workletUrl: string; // Used as given: Vite's ?url import already carries the base
  assetBase?: string; // Where the site is served from, `/` by default
}

const VIEW_MODES: readonly ViewMode[] = ['stadium', 'editor', 'grooves', 'improv'];

// Every rule the page runs, behind the commands the screens call. The engine and the storage come in as arguments
export class Session {
  private database: Database;
  private prefs: Preferences;
  private dialogs: Dialogs;
  private transport: Transport;
  readonly improv: Improv;
  private visualScheduler = new VisualScheduler();
  private listeners = new Set<(change: SessionChange) => void>();

  // A normalized copy of the factory 4/4 Metronome, so edits never reach the factory list
  private _preset: Preset = normalizePreset(FACTORY_PRESETS[0]);
  // Stadium opens a first visit (AD-030); a saved screen wins
  private _view: ViewMode = 'stadium';
  private _isPlaying = false;

  readonly mix: TrackMix = createTrackMix();
  figure: Figure | null = null; // Stamped by grid clicks; null toggles single steps
  // The bar the Editor shows, and the bar in play, which is the first one when stopped
  viewBar = 0;
  playBar = 0;
  // The bar count since Play and the step last drawn
  position = { bar: 1, step: -1 };
  // The first Play waits for the kit to load, and a song pressed meanwhile must not stop it
  isStarting = false;
  hasUnsavedEdits = false;
  selectedPresetValue = sourceValue('factory', 'default'); // Where the selector returns when a load is declined
  private selectorValue = sourceValue('factory', 'default'); // What the preset selector asks for last
  lastTick: TickDetail | null = null;
  // A live tempo set manually while playing holds until the next tick or stop/load replaces it
  private bpmOverride: number | null = null;
  // The tempo a Trainer turned off during playback left in the engine, until Stop, a preset load or a step replaces it
  private rampedBpm: number | null = null;
  // Whole seconds since the last Play; a stop holds the count until the next Play
  practiceSeconds = 0;
  private practiceStart = 0;
  private practiceInterval: ReturnType<typeof setInterval> | null = null;
  private typedTrainer: TrainerFields | null = null; // Null while the form shows the preset's settings
  clickSound: string;
  // What the selectors list
  readonly signaturePresets = SIGNATURE_PRESETS;
  readonly genrePresets = GENRE_PRESETS;
  readonly trainerPresets = SPEED_TRAINER_PRESETS;
  readonly factoryGrooves = FACTORY_GROOVES;
  readonly catalog: Catalog;

  constructor({ engine, database, prefs, dialogs, wasmUrl, workletUrl, assetBase = '/' }: SessionOptions) {
    this.database = database;
    this.prefs = prefs;
    this.dialogs = dialogs;
    const storedMode = prefs.get('viewMode');
    if (storedMode && VIEW_MODES.includes(storedMode as ViewMode)) this._view = storedMode as ViewMode;
    this.clickSound = prefs.get('clickSound') || 'digital';
    const asset = (path: string) => withBase(assetBase, path);
    this.transport = new Transport(engine, { wasmUrl: asset(wasmUrl), workletUrl }, {
      asset,
      preset: () => this._preset,
      mix: this.mix,
      clickSound: () => this.clickSound,
      onEngineReady: () => this.improv.syncVolume(),
    });
    this.improv = new Improv(engine, prefs, {
      asset,
      startEngine: () => this.transport.startEngine(),
      changed: () => this.emit('improv'),
    });
    this.catalog = {
      ...STATIC_CATALOG,
      userPresets: () => this.database.getAllPresets().then(presets =>
        presets.map(preset => ({ value: sourceValue('user', preset.id), label: preset.name, preset }))
      ),
      userGrooves: () => this.database.getAllGrooves().then(grooves =>
        grooves.map(groove => ({ value: sourceValue('user', groove.id), label: groove.name, groove }))
      ),
    };
    this.transport.onTick((detail) => {
      this.visualScheduler.schedule(() => this.onTick(detail), this.transport.visualDelayMs());
    });
  }

  get preset(): Preset {
    return this._preset;
  }

  get isPlaying(): boolean {
    return this._isPlaying;
  }

  get view(): ViewMode {
    return this._view;
  }

  // Authoritative tempo for screens: live tick while playing (or a manual change before the next tick),
  // Trainer start tempo before the first tick, and the preset tempo when stopped
  get displayBpm(): number {
    if (!this._isPlaying) return this._preset.bpm;
    if (this.bpmOverride !== null) return this.bpmOverride;
    if (this.lastTick) return Number(this.lastTick.currentBpm);
    return startBpmFor(this._preset);
  }

  subscribe(listener: (change: SessionChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: SessionChange) {
    this.listeners.forEach(listener => listener(change));
  }

  private markEdited() {
    this.hasUnsavedEdits = true;
    this.emit('edits');
  }

  sampleRate(): number {
    return this.transport.sampleRate();
  }

  latencyMs(): number {
    return this.transport.visualDelayMs();
  }

  startEngine(): Promise<void> {
    return this.transport.startEngine();
  }

  // --- Transport ---

  togglePlay(): void {
    this.isStarting = !this._isPlaying;
    this.transport.initAudio().then(() => {
      if (this._isPlaying) {
        this.transport.stop();
        this._isPlaying = false;
        this.rampedBpm = null; // The next Play starts from the preset
        this.lastTick = null; // Nor is this run's last tempo the next run's
        this.bpmOverride = null;
        this.visualScheduler.cancelAll();
        this.viewBar = 0;
        this.playBar = 0;
        this.position = { bar: 1, step: -1 };
        this.stopPracticeTimer();
      } else {
        this.viewBar = 0; // A bar pressed while stopped gives way to the first bar in play
        this.transport.syncAudioSettings();
        this.transport.start();
        this._isPlaying = true;
      }
      this.emit('playback');
      if (this._isPlaying) this.startPracticeTimer();
    }).catch(() => {
      // Transport clears its pending init promise on failure so the next gesture retries cleanly
    }).finally(() => {
      this.isStarting = false;
    });
  }

  private startPracticeTimer() {
    this.stopPracticeTimer();
    this.practiceStart = Date.now();
    this.practiceSeconds = 0;
    this.emit('timer');
    this.practiceInterval = setInterval(() => {
      this.practiceSeconds = Math.floor((Date.now() - this.practiceStart) / 1000);
      this.emit('timer');
    }, 1000);
  }

  private stopPracticeTimer() {
    if (this.practiceInterval !== null) clearInterval(this.practiceInterval);
    this.practiceInterval = null;
  }

  // Draws one tick once its sound has left the device
  private onTick(detail: TickDetail) {
    // Ticks still in flight after stop must not restart anything
    if (!this._isPlaying) return;
    // The engine may not have taken a shorter pattern yet
    const located = locateCell(this.preset, detail.beatIndex);
    if (!located) return;

    this.lastTick = detail;
    this.bpmOverride = null;
    const { bar, inBar: step } = located;

    // A bar pressed during playback holds until here
    if (bar !== this.playBar) {
      this.playBar = bar;
      this.viewBar = bar;
      this.emit('grid');
    }

    // Steps only rise within a bar, so anything else is a wrap to the next one
    if (step <= this.position.step) this.position.bar++;
    this.position.step = step;
    this.emit('tick');
  }

  setBpm(bpm: number) {
    this.preset.bpm = bpm;
    this.rampedBpm = null; // The engine now plays this tempo
    this.bpmOverride = this._isPlaying ? bpm : null;
    this.transport.setBpm(bpm);
    this.emit('tempo');
    this.markEdited();
  }

  // The tempo a step starts from: the one a ramp left in the engine, or the preset's
  private get steppingBpm(): number {
    return this.rampedBpm ?? this.preset.bpm;
  }

  // A running Trainer owns the tempo, and a bound stops the step
  canStepBpm(step: TempoStep): boolean {
    return !this.preset.trainerSettings.enabled && steppedBpm(this.steppingBpm, step) !== this.steppingBpm;
  }

  // True when the tempo moved
  stepBpm(step: TempoStep): boolean {
    if (!this.canStepBpm(step)) return false;
    this.setBpm(steppedBpm(this.steppingBpm, step));
    return true;
  }

  // True when the key stepped the tempo, so the page keeps it from the browser. A refused key stays the browser's
  pressTempoKey(key: string, { modifier, target }: { modifier: boolean; target: KeyTarget | null }): boolean {
    if (this.view !== 'stadium' || (target && typesText(target))) return false;
    const step = tempoKeyStep(key, modifier);
    return step !== null && this.stepBpm(step);
  }

  async setClickSound(sound: string) {
    this.clickSound = sound;
    this.prefs.set('clickSound', sound);
    try {
      await this.transport.syncClickSound();
    } catch (err) {
      console.error("Failed to sync click sound on selector change:", err);
    }
  }

  setView(mode: ViewMode) {
    this._view = mode;
    this.prefs.set('viewMode', mode);
    this.emit('view');
    if (mode === 'improv') this.improv.loadSelectedTimbre();
  }

  // --- Editing ---

  private replacePattern(pattern: Pattern) {
    const { beatCells: _oldBeatCells, ...rest } = this.preset;
    this._preset = { ...rest, ...pattern };
  }

  setTimeSignature(num: number, den: number): TimeSignatureResult {
    const outcome = changeTimeSignature(this.preset, num, den);
    if (outcome.status === 'too-long' || outcome.status === 'invalid') return 'too-long';
    if (outcome.status === 'unchanged') return 'unchanged';
    if (outcome.droppedBars > 0 && !this.dialogs.confirm('Changing the time signature keeps only bar 1. Continue?')) {
      return 'declined';
    }

    this.visualScheduler.cancelAll(); // Ticks of the old bar length must not draw on the new one
    this.replacePattern(outcome.pattern);
    this.viewBar = 0;
    this.playBar = 0;

    this.emit('grid');
    this.transport.syncPlaybackSettings();
    this.markEdited();
    return 'changed';
  }

  // Changes one cell of the bar on view, or stamps the selected figure over its beat.
  // A tuplet figure outside /4 changes nothing
  editStep(trackId: number, step: number) {
    const outcome = editCell(this.preset, { bar: this.viewBar, cell: step, trackId, figure: this.figure });
    if (!outcome.changed) return;

    this.replacePattern(outcome.pattern);
    // A beat that changed kind moves every track's cells
    if (outcome.layoutChanged) this.transport.syncLayout();
    else this.transport.sendTrack(trackId);
    this.emit('grid');
    this.markEdited();
  }

  selectFigure(figure: Figure | null) {
    this.figure = figure;
  }

  showBar(bar: number) {
    this.viewBar = bar;
    this.emit('grid');
  }

  toggleMute(trackId: number) {
    toggleMute(this.mix, trackId);
    this.sendMix();
  }

  toggleSolo(trackId: number) {
    toggleSolo(this.mix, trackId);
    this.sendMix();
  }

  private sendMix() {
    this.transport.syncMix();
    this.emit('mix');
  }

  // The Trainer form as the user left it, typed or not yet committed
  get trainerFields(): TrainerFields {
    return this.typedTrainer ?? trainerFieldsOf(this.preset.trainerSettings);
  }

  setTrainerFields(fields: TrainerFields) {
    this.typedTrainer = fields;
  }

  // During playback a running Trainer takes the change on beat 1
  setTrainer(settings: TrainerSettings) {
    // A disable keeps the engine's live tempo (syncPlaybackSettings sends no BPM), so steps start from where the ramp got to
    const ramping = this._isPlaying && this.preset.trainerSettings.enabled;
    if (settings.enabled) this.rampedBpm = null;
    else if (ramping) this.rampedBpm = this.lastTick ? Number(this.lastTick.currentBpm) : startBpmFor(this.preset);
    this.preset.trainerSettings = settings;
    this.transport.syncPlaybackSettings();
    this.markEdited();
    this.emit('trainer');
  }

  // --- Library ---

  // Loads what the preset selector names. False when a song is declined, so the selector goes back
  loadPreset(value: string): boolean {
    this.selectorValue = value;
    const source = parseSource(value);
    if (source?.kind === 'factory') {
      const preset = factoryPreset(source.id);
      if (preset) this.applyPreset(preset);
    } else if (source?.kind === 'song') {
      const song = findSong(source.id);
      if (song && !this.useSong(song)) {
        this.selectorValue = this.selectedPresetValue;
        return false;
      }
    } else if (source?.kind === 'user') {
      this.database.getAllPresets().then(userPresets => {
        const p = userPresets.find(up => up.id === source.id);
        if (p) this.applyPreset(p);
      });
    }
    return true;
  }

  private applyPreset(storedPreset: StoredPreset) {
    this.visualScheduler.cancelAll(); // Ticks of the previous preset must not overwrite this one
    const preset = completeKit(normalizePreset(storedPreset));
    this._preset = preset;
    this.rampedBpm = null;
    this.lastTick = null; // The engine jumps to this preset's start tempo
    this.bpmOverride = null;
    this.viewBar = 0;
    this.playBar = 0;

    preset.timeSignature = timeSignatureOf(preset);

    this.transport.syncAudioSettings();
    // A pattern of 4 bars starts from its first bar, without touching the pulse
    if (this._isPlaying && barCount(preset) > 1) this.transport.restartPattern();

    this.hasUnsavedEdits = false;
    this.selectedPresetValue = this.selectorValue;
    this.typedTrainer = null; // The form now shows this preset's settings
    this.emit('preset');
  }

  // Stores a copy of the pattern under a new name and makes it the active preset
  savePreset(name: string): Promise<void> {
    const id = 'user_' + Date.now();
    const preset = this.preset;
    const normalized = normalizePattern(preset);
    const newPreset: Preset = {
      id,
      name: name.trim() || 'Custom Preset',
      bpm: preset.bpm,
      ...normalized,
      trainerSettings: structuredClone(preset.trainerSettings),
    };

    return this.database.savePreset(newPreset).then(() => {
      this._preset = newPreset;
      this.hasUnsavedEdits = false;
      this.selectedPresetValue = sourceValue('user', id);
      this.selectorValue = this.selectedPresetValue;
      this.emit('library');
    });
  }

  userPresets(): Promise<Preset[]> {
    return this.database.getAllPresets();
  }

  isSongLoaded(song: Song): boolean {
    return this.preset.id === song.id;
  }

  // Loads a song unless the user keeps the edits it would replace
  useSong(song: Song): boolean {
    if (this.isSongLoaded(song)) return true;
    if (this.hasUnsavedEdits && !this.dialogs.confirm(`Discard your unsaved changes and load ${song.title}?`)) return false;
    this.selectorValue = sourceValue('song', song.id);
    this.applyPreset(songToPreset(song));
    return true;
  }

  playSong(song: Song) {
    const loaded = this.isSongLoaded(song);
    if (!this.useSong(song)) return;
    if (loaded || !(this._isPlaying || this.isStarting)) this.togglePlay(); // Playing another song carries on at its tempo
  }

  // Writes a groove's drum tracks over the bar on view. In /4 beat n of the bar takes the kind and hits of groove
  // beat n mod B; elsewhere a tuplet groove goes straight first, and the bar repeats the groove cell by cell
  applyGroove(value: string) {
    const source = parseSource(value);

    const applyPattern = (groove: GroovePattern) => {
      const outcome = applyGroovePattern(this.preset, this.viewBar, groove);
      if (!outcome.changed) return;
      this.replacePattern(outcome.pattern);
      this.emit('grid');
      this.transport.syncPlaybackSettings();
      this.markEdited();
    };

    if (source?.kind === 'factory') {
      const g = factoryGroove(source.id);
      if (g) applyPattern({ measureLength: g.length, gridData: g.tracks });
    } else if (source?.kind === 'user') {
      this.database.getAllGrooves().then(grooves => {
        const g = grooves.find(ug => ug.id === source.id);
        if (g) applyPattern({ measureLength: g.measureLength, gridData: g.gridData, beatCells: g.beatCells });
      });
    }
  }

  // Stores the drum tracks of the bar on view as a groove, with its beats' cells while one is a tuplet
  saveGroove(name: string): Promise<void> {
    const groove = extractGroove(this.preset, this.viewBar);
    const id = 'groove_' + Date.now();
    const newGroove: CustomGroove = {
      id,
      name,
      measureLength: groove.measureLength,
      gridData: groove.gridData as Record<number, number[]>,
      ...(groove.beatCells ? { beatCells: [...groove.beatCells] } : {}),
    };
    return this.database.saveGroove(newGroove);
  }

  userGrooves(): Promise<CustomGroove[]> {
    return this.database.getAllGrooves();
  }
}
