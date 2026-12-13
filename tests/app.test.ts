import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { MetronomeNode } from '../src/audio/MetronomeNode';
import { SONGS } from '../src/domain/songs';
import { STADIUM_GROUPS, TRACKS } from '../src/domain/kit';
import { CHORD_FAMILIES, CHORD_TYPES, ROOTS } from '../src/domain/chords';

const mockInit = vi.fn().mockResolvedValue(undefined);
const mockLoadSample = vi.fn().mockResolvedValue(undefined);
const mockLoadTake = vi.fn().mockResolvedValue(undefined);
const mockSetClickMode = vi.fn();
const mockPadLoad = vi.fn().mockResolvedValue(undefined);

// Every message the page sends the audio node, in order
const audioCalls: { method: string; args: any[] }[] = [];
const recorded = (method: string) => vi.fn((...args: any[]) => {
  audioCalls.push({ method, args });
});
let mockNode: any;
let mockVisualDelay = 0;

vi.mock('../src/audio/MetronomeNode', () => {
  return {
    MetronomeNode: class MockMetronomeNode {
      private tickListeners = new Set<(tick: any) => void>();
      init = mockInit;
      resumeContext = vi.fn().mockResolvedValue(undefined);
      start = recorded('start');
      stop = recorded('stop');
      setBpm = recorded('setBpm');
      commitPattern = recorded('commitPattern');
      restartPattern = recorded('restartPattern');
      updateGrid = recorded('updateGrid');
      setTrainer = recorded('setTrainer');
      replaceTrainer = recorded('replaceTrainer');
      loadSample = mockLoadSample;
      loadTake = mockLoadTake;
      setClickMode = mockSetClickMode;
      padPlay = recorded('padPlay');
      padStop = recorded('padStop');
      padVolume = recorded('padVolume');
      padLoadBegin = recorded('padLoadBegin');
      padLoadEnd = recorded('padLoadEnd');
      padLoad = mockPadLoad;
      visualDelayMs = () => mockVisualDelay;
      sampleRate = () => 44100;
      onTick = (listener: (tick: any) => void) => {
        this.tickListeners.add(listener);
        return () => this.tickListeners.delete(listener);
      };
      emitTick = (detail: any) => {
        this.tickListeners.forEach(listener => listener(detail));
      };

      constructor() {
        mockNode = this;
      }
    }
  };
});

// Mock Web Audio API for test environment
class MockAudioContext {
  state = 'suspended';
  audioWorklet = {
    addModule: vi.fn().mockResolvedValue(undefined),
  };
  destination = {};
  resume = vi.fn().mockResolvedValue(undefined);
}

class MockMessagePort {
  postMessage = vi.fn();
  start = vi.fn();
  onmessage = null;
}

class MockAudioWorkletNode {
  port = new MockMessagePort();
  connect = vi.fn();
  onprocessorerror = null;
}

vi.stubGlobal('AudioContext', MockAudioContext);
vi.stubGlobal('AudioWorkletNode', MockAudioWorkletNode);

const mockGsap = {
  killTweensOf: vi.fn(),
  set: vi.fn(),
  to: vi.fn(),
  fromTo: vi.fn(),
};
vi.stubGlobal('gsap', mockGsap);

describe('Integration Test', () => {
  it('should load main.ts without throwing and sanitize/validate time signature', async () => {
    const htmlPath = path.resolve(__dirname, '../index.html');
    let html = fs.readFileSync(htmlPath, 'utf8');
    // Strip stylesheet links to avoid happy-dom fetch errors
    html = html.replace(/<link[^>]*stylesheet[^>]*>/g, '');
    document.documentElement.innerHTML = html;

    // Spy on global alert
    const alertSpy = vi.fn();
    vi.stubGlobal('alert', alertSpy);

    // This will trigger main.ts execution
    await import('../src/main');

    const timeSigNum = document.getElementById('time-sig-num') as HTMLInputElement;
    const timeSigDen = document.getElementById('time-sig-den') as HTMLSelectElement;

    // 1. Numerator Input Sanitization
    timeSigDen.value = '16'; // Set denominator to 16 so that 16 steps does not exceed 32 max steps
    timeSigNum.value = '20'; // > 16 limit
    timeSigNum.onchange?.(new Event('change'));
    expect(timeSigNum.value).toBe('16');

    timeSigNum.value = '0'; // < 1 limit
    timeSigNum.onchange?.(new Event('change'));
    expect(timeSigNum.value).toBe('1');

    timeSigNum.value = 'abc'; // non-numeric
    timeSigNum.onchange?.(new Event('change'));
    expect(timeSigNum.value).toBe('1');

    // 2. Revert UI on Max Step Validation Failure (measureLength > 32 steps)
    // Setup valid 4/4 first
    timeSigNum.value = '4';
    timeSigDen.value = '4';
    timeSigNum.onchange?.(new Event('change'));

    // Trigger invalid transition (10/4, which translates to 40 steps, > 32 max)
    timeSigNum.value = '10';
    timeSigDen.value = '4';
    timeSigNum.onchange?.(new Event('change'));

    expect(alertSpy).toHaveBeenCalledWith('Time signature exceeds the maximum limit of 32 steps!');
    // Reverted back to 4/4
    expect(timeSigNum.value).toBe('4');
    expect(timeSigDen.value).toBe('4');
  });

  it('should handle click sound variation selector changes, race conditions and fetch rejections', async () => {
    vi.resetModules();
    const htmlPath = path.resolve(__dirname, '../index.html');
    let html = fs.readFileSync(htmlPath, 'utf8');
    html = html.replace(/<link[^>]*stylesheet[^>]*>/g, '');
    document.documentElement.innerHTML = html;

    mockSetClickMode.mockClear();
    
    // Custom mock for loadSample to control its resolution/rejection time
    let resolveLoadPromise: (() => void)[] = [];
    let rejectLoadPromise: ((err: Error) => void)[] = [];
    mockLoadSample.mockImplementation((sampleId: number) => {
      if (sampleId === 0) {
        return new Promise<void>((resolve, reject) => {
          resolveLoadPromise.push(resolve);
          rejectLoadPromise.push(reject);
        });
      }
      return Promise.resolve();
    });
    mockLoadSample.mockClear();

    // Import main.ts
    await import('../src/main');

    const clickSoundSelector = document.getElementById('click-sound-selector') as HTMLSelectElement;
    const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;

    // 1. Initial play initialization
    btnPlay.click();
    // Flush the click microtasks
    await new Promise(process.nextTick);

    // Initial syncClickSound gets called. Since initially it is 'digital', loadSample isn't called.
    expect(mockSetClickMode).toHaveBeenCalledWith(0);
    mockSetClickMode.mockClear();

    // 2. Select a WAV sound (e.g. woodblock)
    clickSoundSelector.value = 'woodblock';
    const onChangePromise1 = clickSoundSelector.onchange?.(new Event('change'));

    expect(mockLoadSample).toHaveBeenCalledWith(0, '/woodblock.wav');
    expect(resolveLoadPromise.length).toBe(1);

    // Resolve the promise
    resolveLoadPromise[0]();
    await onChangePromise1;

    expect(mockSetClickMode).toHaveBeenCalledWith(1);
    mockSetClickMode.mockClear();
    mockLoadSample.mockClear();
    resolveLoadPromise = [];
    rejectLoadPromise = [];

    // 3. Test fetch rejection error handling
    clickSoundSelector.value = 'cowbell';
    const onChangePromise2 = clickSoundSelector.onchange?.(new Event('change'));

    expect(mockLoadSample).toHaveBeenCalledWith(0, '/cowbell.wav');
    expect(rejectLoadPromise.length).toBe(1);

    // Reject the promise
    rejectLoadPromise[0](new Error('Fetch failed'));
    await onChangePromise2;

    // Should log warning/error and fallback to digital (mode 0)
    expect(mockSetClickMode).toHaveBeenCalledWith(0);
    mockSetClickMode.mockClear();
    mockLoadSample.mockClear();
    resolveLoadPromise = [];
    rejectLoadPromise = [];

    // 4. Test race condition (woodblock starts loading, then user switches to stick)
    clickSoundSelector.value = 'woodblock';
    const onChangePromiseWoodblock = clickSoundSelector.onchange?.(new Event('change')); // loadId 1
    
    clickSoundSelector.value = 'stick';
    const onChangePromiseStick = clickSoundSelector.onchange?.(new Event('change')); // loadId 2

    // Now resolve woodblock load (loadId 1)
    resolveLoadPromise[0]();
    await onChangePromiseWoodblock;

    // Since loadId 1 is older than the active one (loadId 2), it should NOT set click mode to 1.
    expect(mockSetClickMode).not.toHaveBeenCalled();

    // Resolve stick load (loadId 2)
    resolveLoadPromise[1]();
    await onChangePromiseStick;

    // Since loadId 2 is the active one, it should set click mode to 1.
    expect(mockSetClickMode).toHaveBeenCalledWith(1);
    mockSetClickMode.mockClear();
    mockLoadSample.mockClear();
    resolveLoadPromise = [];
    rejectLoadPromise = [];

    // 5. Test race condition switching to digital: woodblock starts loading, user switches to digital.
    clickSoundSelector.value = 'woodblock';
    const onChangePromiseWoodblock2 = clickSoundSelector.onchange?.(new Event('change'));

    clickSoundSelector.value = 'digital';
    const onChangePromiseDigital = clickSoundSelector.onchange?.(new Event('change'));

    // Digital sets click mode 0 synchronously.
    expect(mockSetClickMode).toHaveBeenCalledWith(0);
    mockSetClickMode.mockClear();

    // Now resolve woodblock load
    resolveLoadPromise[0]();
    await onChangePromiseWoodblock2;

    // Since digital was selected, the woodblock load should be discarded and NOT set click mode to 1.
    expect(mockSetClickMode).not.toHaveBeenCalled();
  });
});

import { openDatabase } from '../src/storage/database';

describe('Database IndexedDB Upgrade', () => {
  it('should initialize Database and allow saving custom grooves', async () => {
    const database = openDatabase();
    expect(database).toBeDefined();

    const testGroove = {
      id: 'test-groove',
      name: 'Test Groove',
      gridData: {
        1: [1, 0, 0, 0],
        2: [0, 0, 1, 0],
        3: [1, 1, 1, 1]
      },
      measureLength: 4
    };

    // Save groove (should resolve even if IDB fallback is active)
    await expect(database.saveGroove(testGroove)).resolves.not.toThrow();

    // Get all grooves
    const grooves = await database.getAllGrooves();
    expect(Array.isArray(grooves)).toBe(true);
  });
});

// In-memory stand-in for the browser database, so the real Database reads and writes it
function fakeIndexedDB(presets: any[]) {
  const stores: Record<string, Map<string, any>> = {
    presets: new Map(presets.map(preset => [preset.id, preset])),
    grooves: new Map(),
  };
  const request = (result?: any) => {
    const req: any = { result };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  const db = {
    transaction: () => ({
      objectStore: (name: string) => ({
        getAll: () => request([...stores[name].values()]),
        put: (record: any) => {
          stores[name].set(record.id, structuredClone(record));
          return request();
        },
      }),
    }),
  };
  (globalThis as any).indexedDB = { open: () => request(db) };
  return stores;
}

const flush = async () => {
  for (let i = 0; i < 20; i++) await new Promise(process.nextTick);
};

function storedPreset(overrides: Record<string, unknown> = {}) {
  return {
    id: 'stored',
    name: 'Stored',
    bpm: 100,
    timeSignature: '4/4',
    measureLength: 16,
    swing: 50,
    gridData: {
      0: [2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      1: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      2: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      3: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    },
    trainerSettings: { enabled: false, startBpm: 80, targetBpm: 160, increment: 5, stepType: 'measures', stepValue: 4, curve: 'stepped' },
    ...overrides,
  };
}

async function openPage(presets: any[] = []) {
  vi.resetModules();
  const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
  document.documentElement.innerHTML = html.replace(/<link[^>]*stylesheet[^>]*>/g, '');
  const stores = fakeIndexedDB(presets);
  audioCalls.length = 0;
  mockVisualDelay = 0;
  await import('../src/main');
  await flush();
  return stores;
}

const rootButton = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('#chord-roots button')].find(button => button.textContent === name)!;
const typeButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('#chord-types button')].find(button => button.textContent === label)!;

// Reaches a chord by name with the clicks a musician needs: one if it shares its root or type with the selection, two
// within one tick if not, which the pad settles as one chord (CHD-33)
function pressChord(name: string) {
  const root = [...ROOTS].sort((a, b) => b.length - a.length).find(candidate => name.startsWith(candidate))!;
  const [rootBtn, typeBtn] = [rootButton(root), typeButton(name.slice(root.length) || 'maj')];
  const rootMarked = !!rootBtn.dataset.state;
  const typeMarked = !!typeBtn.dataset.state;
  if (!typeMarked) typeBtn.click();
  if (!rootMarked || typeMarked) rootBtn.click();
}

function pressedChords() {
  const pressed = (list: string) => document.querySelector(`${list} button[aria-pressed="true"]`)?.textContent;
  const [root, type] = [pressed('#chord-roots'), pressed('#chord-types')];
  return root && type ? [root + (type === 'maj' ? '' : type)] : [];
}

const byId = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as unknown as T;

async function selectPreset(value: string) {
  const selector = byId<HTMLSelectElement>('preset-selector');
  selector.value = value;
  selector.dispatchEvent(new Event('change'));
  await flush();
}

const clickPlay = async () => {
  byId<HTMLButtonElement>('btn-play').click();
  await flush();
};

const calls = (method: string) => audioCalls.filter(call => call.method === method).map(call => call.args);
const lastCall = (method: string) => calls(method).at(-1) as any[];
const lastPattern = () => lastCall('commitPattern')[0];
const lastTrackGrid = (trackId: number): number[] => {
  for (let i = audioCalls.length - 1; i >= 0; i--) {
    const call = audioCalls[i];
    if (call.method === 'updateGrid' && call.args[0] === trackId) return [...call.args[1]];
    if (call.method === 'commitPattern') return [...call.args[0].grids[trackId]];
  }
  throw new Error(`No grid sent for track ${trackId}`);
};

const tick = (detail: { currentBpm: number; beatIndex?: number; activeTrackIds?: number[] }) => {
  mockNode.emitTick({ beatIndex: 0, activeTrackIds: [], ...detail });
};

function expectNoBeatRendered() {
  expect(byId('bpm-number').innerText).toBe('120');
  expect(byId('stadium-bpm').innerText).toBe('120.0');
  expect(byId('stadium-status').innerText).toBe('Trainer Off');
  expect(document.querySelector('.clock-label.active')).toBeNull();
  expect(mockGsap.fromTo).not.toHaveBeenCalled();
}

describe('Precise page', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as any).indexedDB;
  });

  it('swing_04 save omits swing', async () => {
    const stores = await openPage([storedPreset()]);
    await selectPreset('user:stored');

    byId('preset-name').value = 'Saved again';
    byId<HTMLButtonElement>('btn-save').click();
    await flush();

    const saved = [...stores.presets.values()].find(preset => preset.name === 'Saved again');
    const { swing: _swing, id: _id, name: _name, ...expected } = storedPreset();
    expect(saved).toMatchObject(expected);
    expect(saved).not.toHaveProperty('swing');
    // Loading and saving a copy leaves the original record as it was
    expect(stores.presets.get('stored')).toEqual(storedPreset());
  });

  it('train_12 settings keep live bpm', async () => {
    await openPage();
    await clickPlay();
    audioCalls.length = 0;

    byId('time-sig-num').value = '3';
    byId('time-sig-num').dispatchEvent(new Event('change'));
    expect(lastPattern().measureLength).toBe(12);

    document.querySelector<HTMLElement>('.step-cell[data-track="1"]')!.click();
    expect(lastCall('updateGrid')[0]).toBe(1);
    expect([...lastCall('updateGrid')[1]].slice(0, 2)).toEqual([1, 0]);

    const grooves = byId<HTMLSelectElement>('groove-selector');
    grooves.value = 'factory:metal';
    grooves.dispatchEvent(new Event('change'));
    expect(lastTrackGrid(3)).toEqual(new Array(12).fill(1));

    const trainerEdits: [string, string, Record<string, unknown>][] = [
      ['trainer-start', '90', { startBpm: 90 }],
      ['trainer-target', '150', { targetBpm: 150 }],
      ['trainer-inc', '3', { increment: 3 }],
      ['trainer-val', '2', { stepValue: 2 }],
      ['trainer-type', 'seconds', { stepType: 'seconds' }],
      ['trainer-curve', 'smooth', { curve: 'smooth' }],
    ];
    trainerEdits.forEach(([id, value, sent]) => {
      byId(id).value = value;
      byId(id).dispatchEvent(new Event('change'));
      expect(lastCall('setTrainer')[0]).toMatchObject(sent);
    });
    byId('trainer-enable').checked = true;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    expect(lastCall('setTrainer')[0]).toMatchObject({ enabled: true });

    expect(calls('setBpm')).toEqual([]);
  });

  it('swing_03 stored swing sends nothing', async () => {
    await openPage([storedPreset()]);
    await clickPlay();
    audioCalls.length = 0;

    await selectPreset('user:stored');

    expect(lastCall('setBpm')).toEqual([100]);
    expect(lastPattern().measureLength).toBe(16);
    expect(JSON.stringify(audioCalls)).not.toMatch(/swing/i);
  });

  it('legacy 12/8 preset loads expanded', async () => {
    const legacy = storedPreset({
      bpm: 100,
      timeSignature: '12/8',
      measureLength: 12,
      gridData: { 0: [2, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 1: [], 2: [], 3: [] },
    });
    const stores = await openPage([legacy]);
    await clickPlay();
    audioCalls.length = 0;

    await selectPreset('user:stored');

    expect(byId('bpm-slider').value).toBe('150');
    expect(byId('bpm-number').innerText).toBe('150');
    expect(byId('panel-header-text').textContent).toContain('12/8  ·  150 BPM');
    expect(byId('stadium-bpm').innerText).toBe('150.0');
    expect(byId('time-sig-num').value).toBe('12');
    expect(byId('time-sig-den').value).toBe('8');

    const clickCells = [...document.querySelectorAll<HTMLElement>('.step-cell[data-track="0"]')];
    expect(clickCells).toHaveLength(24);
    const hitSteps = clickCells.flatMap((cell, step) =>
      cell.classList.contains('active') || cell.classList.contains('accent') ? [step] : []);
    expect(hitSteps).toEqual([0, 6, 12, 18]);

    expect(lastCall('setBpm')).toEqual([150]);
    expect(lastPattern().measureLength).toBe(24);
    // Loading converts in memory; the stored record changes only on save
    expect(stores.presets.get('stored')).toEqual(legacy);
  });

  it('train_22 preset load shows its start bpm during playback', async () => {
    const trainerOn = storedPreset();
    (trainerOn.trainerSettings as any).enabled = true;
    await openPage([trainerOn]);
    mockVisualDelay = 20;
    await clickPlay();
    tick({ currentBpm: 125, beatIndex: 4, activeTrackIds: [] }); // From the old preset, still delayed

    await selectPreset('user:stored');
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(document.getElementById('bpm-number')!.innerText).toBe('80');
    expect(document.getElementById('stadium-bpm')!.innerText).toBe('80.0');
    expect((document.getElementById('bpm-slider') as HTMLInputElement).value).toBe('100');
  });

  it('train_17 preset load replaces trainer immediately', async () => {
    const trainerOn = storedPreset();
    (trainerOn.trainerSettings as any).enabled = true;
    await openPage([trainerOn]);
    await clickPlay();
    audioCalls.length = 0;

    await selectPreset('user:stored');
    expect(lastCall('replaceTrainer')[0]).toMatchObject({ enabled: true });
    expect(audioCalls.some(call => call.method === 'setTrainer')).toBe(false);

    audioCalls.length = 0;
    const increment = document.getElementById('trainer-inc') as HTMLInputElement;
    increment.value = '9';
    increment.onchange?.(new Event('change'));
    expect(lastCall('setTrainer')[0]).toMatchObject({ increment: 9 });
    expect(audioCalls.some(call => call.method === 'replaceTrainer')).toBe(false);
  });

  it('preset start bpm applies on load and play', async () => {
    const trainerOn = storedPreset();
    (trainerOn.trainerSettings as any).enabled = true;
    await openPage([trainerOn]);
    await clickPlay();
    audioCalls.length = 0;

    await selectPreset('user:stored');
    expect(lastCall('setBpm')).toEqual([80]);

    await selectPreset('factory:metal');
    expect(lastCall('setBpm')).toEqual([140]);

    await selectPreset('user:stored');
    await clickPlay(); // Stop
    audioCalls.length = 0;
    await clickPlay();

    const order = audioCalls.map(call => call.method);
    expect(order.indexOf('setBpm')).toBeLessThan(order.indexOf('start'));
    expect(lastCall('setBpm')).toEqual([80]);
    expect(byId('bpm-number').innerText).toBe('100');
  });

  it('train_10 slider sends bpm immediately', async () => {
    await openPage();
    byId('trainer-enable').checked = true;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    await clickPlay();
    audioCalls.length = 0;

    byId('bpm-slider').value = '150';
    byId('bpm-slider').dispatchEvent(new Event('input'));

    expect(calls('setBpm')).toEqual([[150]]);
    expect(byId('bpm-number').innerText).toBe('150');
  });

  it('train_13 editor shows live bpm', async () => {
    await openPage();
    await clickPlay();

    tick({ currentBpm: 125 });
    expect(byId('bpm-number').innerText).toBe('125');

    tick({ currentBpm: 127.34 });
    expect(byId('bpm-number').innerText).toBe('127.3');

    byId('trainer-enable').checked = true;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    tick({ currentBpm: 130 });
    expect(byId('bpm-number').innerText).toBe('130');
  });

  it('train_14 stop shows preset bpm', async () => {
    await openPage([storedPreset()]);
    await selectPreset('user:stored');
    await clickPlay();
    tick({ currentBpm: 135 });
    expect(byId('bpm-number').innerText).toBe('135');

    await clickPlay();
    expect(byId('bpm-number').innerText).toBe('100');

    // A tick still in flight after Stop must not bring the live BPM back
    tick({ currentBpm: 140 });
    expect(byId('bpm-number').innerText).toBe('100');
  });

  it('vis_01 render waits for latency', async () => {
    vi.useFakeTimers();
    await openPage();
    mockVisualDelay = 200;
    byId('trainer-enable').checked = true;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    await clickPlay();
    mockGsap.fromTo.mockClear();

    tick({ currentBpm: 125, beatIndex: 4, activeTrackIds: [1] });

    vi.advanceTimersByTime(199);
    expectNoBeatRendered();

    vi.advanceTimersByTime(1);
    expect(byId('bpm-number').innerText).toBe('125');
    expect(byId('stadium-bpm').innerText).toBe('125.0');
    expect(byId('stadium-status').innerText).toContain('Trainer 120');
    expect(document.querySelector('.clock-label.active')?.textContent).toBe('2');

    const tweenFor = (target: Element) => mockGsap.fromTo.mock.calls.find(call => call[0] === target);
    const [, from, to] = tweenFor(byId('clock-hand'))!;
    expect(from).toMatchObject({ rotation: 90 });
    expect(to).toMatchObject({ rotation: 112.5, duration: 0.12 });
    expect(tweenFor(byId('orb-1'))).toBeDefined();
  });

  it('vis_03 stop cancels pending render', async () => {
    vi.useFakeTimers();
    await openPage();
    mockVisualDelay = 200;
    await clickPlay();
    mockGsap.fromTo.mockClear();
    tick({ currentBpm: 125, beatIndex: 4, activeTrackIds: [1] });

    await clickPlay(); // Stop
    tick({ currentBpm: 125, beatIndex: 5, activeTrackIds: [1] }); // Still in flight
    vi.advanceTimersByTime(300);
    expectNoBeatRendered();

    await clickPlay();
    tick({ currentBpm: 125, beatIndex: 4, activeTrackIds: [1] });
    await clickPlay(); // Stop
    await clickPlay(); // Play again, so only the cancel can stop the old tick
    vi.advanceTimersByTime(300);
    expectNoBeatRendered();
  });

  it('swing_01 no swing control', async () => {
    await openPage();
    await selectPreset('factory:jazz');

    expect(document.querySelector('#swing-slider')).toBeNull();
    expect(document.querySelector('#swing-display')).toBeNull();
    expect(document.querySelector('label[for="swing-slider"]')).toBeNull();
    const labels = [...document.querySelectorAll('#editor-view label, #editor-view .card-section-title')];
    expect(labels.length).toBeGreaterThan(0);
    labels.forEach(label => expect(label.textContent).not.toMatch(/swing/i));
  });

  it('swing_02 card title is Measure', async () => {
    await openPage();

    const card = byId('time-sig-num').closest('.card');
    expect(card?.querySelector('.card-section-title')?.textContent).toBe('Measure');
  });
});

describe('Interface V2', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as any).indexedDB;
    mockGsap.to.mockClear();
    mockGsap.set.mockClear();
    mockGsap.fromTo.mockClear();
  });

  const text = (selector: string) => document.querySelector(selector)?.textContent?.trim();

  it('shell_01 header controls', async () => {
    await openPage();

    const header = document.querySelector('header')!;
    expect(header.closest('main')).toBeNull();
    expect(header.querySelector('.logo')?.firstChild?.textContent).toBe('METRORIG');
    expect(header.querySelector('.badge')?.textContent).toBe('PRO');
    ['click-sound-selector', 'preset-selector', 'nav-editor', 'nav-stadium', 'nav-grooves'].forEach(id => {
      expect(header.contains(byId(id))).toBe(true);
    });
  });

  it('shell_02 no dead controls', async () => {
    await openPage();

    const header = document.querySelector('header')!;
    expect(header.querySelectorAll('a')).toHaveLength(0);
    expect(header.querySelectorAll('button')).toHaveLength(4);
    ['Presets', 'tune', 'settings'].forEach(word => {
      const visible = [...header.childNodes].map(node => node.nodeName === 'DIV' ? '' : node.textContent).join(' ');
      expect(visible).not.toContain(word);
    });
  });

  it('shell_03 preset groups', async () => {
    await openPage();

    const groups = [...byId('preset-selector').querySelectorAll('optgroup')];
    expect(groups.map(group => group.label)).toEqual(['Time Signatures', 'Drum Grooves', 'Songs', 'Speed Trainer', 'User Presets']);
    groups.forEach(group => expect(group.children.length).toBeGreaterThan(0));
  });

  it('the signature and genre groups list the factory presets in order', async () => {
    await openPage();
    const values = (id: string) => [...byId(id).children].map(opt => (opt as HTMLOptionElement).value);
    expect(values('group-signatures')).toEqual(['factory:default', 'factory:3_4', 'factory:6_8', 'factory:7_8']);
    expect(values('group-genres')).toEqual(['factory:rock', 'factory:metal', 'factory:blues', 'factory:jazz', 'factory:metalcore']);
  });

  it('shell_09 no invented telemetry', async () => {
    await openPage();

    const footer = text('footer')!;
    expect(footer).not.toMatch(/V2\.4\.8|CPU|Hardware Parity|ENGINE/i);
  });

  it('edit_02 opening header', async () => {
    await openPage();
    expect(byId('panel-header-text').textContent).toBe('4/4 Metronome  ·  4/4  ·  120 BPM');
  });

  it('edit_16 tempo bus title', async () => {
    await openPage();

    const card = byId('bpm-number').closest('.card')!;
    expect(card.querySelector('.card-section-title')?.textContent).toBe('TEMPO BUS');
    expect(document.body.textContent).not.toContain('MASTER');
  });

  it('edit_19 no measure code', async () => {
    await openPage();
    expect(byId('time-sig-num').closest('.card')?.textContent).not.toContain('MTR-04');
  });

  it('edit_22 groove label', async () => {
    await openPage();
    expect(text('label[for="groove-selector"]')).toBe('Groove Library');
  });

  it('stad_03 legend', async () => {
    await openPage();

    const entries = [...document.querySelectorAll<HTMLElement>('.clock-legend [data-track]')];
    expect(entries.map(entry => [entry.dataset.track, entry.textContent])).toEqual([
      ['0', 'CLICK'], ['1', 'KICK'], ['2', 'SNARE/TOMS'], ['3', 'CYMBALS'],
    ]);
  });

  it('stad_04 selector label', async () => {
    await openPage();
    expect(text('label[for="stadium-preset-selector"]')).toBe('SPEED TRAINER ROUTINE');
  });

  it('stad_05 timer label', async () => {
    await openPage();

    const block = byId('stadium-timer').parentElement!;
    expect(block.textContent).toContain('ELAPSED REHEARSAL');
  });

  it('stad_09 orb markup', async () => {
    await openPage();

    const names = ['CLICK', 'KICK', 'SNARE/TOMS', 'CYMBALS'];
    names.forEach((name, trackId) => {
      const orb = byId(`orb-${trackId}`);
      expect(orb.dataset.track).toBe(String(trackId));
      expect(orb.querySelector('svg')).not.toBeNull();
      expect(orb.parentElement?.querySelector('.orb-name')?.textContent).toBe(name);
    });
  });

  it('mute_01 controls', async () => {
    await openPage();

    [0, 1, 2, 3].forEach(trackId => {
      expect(byId(`mute-${trackId}`).textContent).toBe('M');
      expect(byId(`solo-${trackId}`).textContent).toBe('S');
      expect(byId(`mute-${trackId}`).closest('[data-track]')?.getAttribute('data-track')).toBe(String(trackId));
    });
  });

  it('time_02 timer in both modes', async () => {
    await openPage();

    expect(byId('editor-view').contains(byId('editor-timer'))).toBe(true);
    expect(byId('stadium-view').contains(byId('stadium-timer'))).toBe(true);
    expect(byId('editor-timer').textContent).toBe('00:00:00');
    expect(byId('stadium-timer').textContent).toBe('00:00:00');
  });

  it('shell_06 footer clock', async () => {
    await openPage();
    expect(byId('footer-clock').textContent).toBe('AUDIO CLOCK: 44.1 kHz 128 SPLS (2.9ms)');
  });

  it('shell_07 footer latency', async () => {
    await openPage();
    await clickPlay();
    mockVisualDelay = 12.34;
    vi.useFakeTimers();

    tick({ currentBpm: 120, beatIndex: 0 });
    vi.advanceTimersByTime(20);
    expect(byId('footer-latency').textContent).toBe('LATENCY: 12.3ms');
  });

  it('shell_08 latency placeholder', async () => {
    await openPage();
    expect(byId('footer-latency').textContent).toBe('LATENCY: --');
  });

  it('time_03 play restarts', async () => {
    await openPage();
    vi.useFakeTimers();
    await clickPlay();
    vi.advanceTimersByTime(3000);
    expect(byId('editor-timer').innerText).toBe('00:00:03');

    await clickPlay(); // Stop
    await clickPlay(); // Play again
    expect(byId('editor-timer').innerText).toBe('00:00:00');
    expect(byId('stadium-timer').innerText).toBe('00:00:00');
    await clickPlay();
  });

  it('time_04 stop keeps value', async () => {
    await openPage();
    vi.useFakeTimers();
    await clickPlay();
    vi.advanceTimersByTime(5000);

    await clickPlay(); // Stop
    vi.advanceTimersByTime(5000);
    expect(byId('editor-timer').innerText).toBe('00:00:05');
    expect(byId('stadium-timer').innerText).toBe('00:00:05');
  });

  it('time_06 same time', async () => {
    localStorage.removeItem('metrorig_view_mode');
    await openPage();
    vi.useFakeTimers();
    await clickPlay();
    vi.advanceTimersByTime(2000);

    byId<HTMLButtonElement>('nav-stadium').click();
    vi.advanceTimersByTime(1000);
    expect(byId('stadium-timer').innerText).toBe('00:00:03');
    expect(byId('editor-timer').innerText).toBe('00:00:03');

    await clickPlay();
    localStorage.removeItem('metrorig_view_mode');
  });

  const cell = (trackId: number, step: number) =>
    document.querySelectorAll<HTMLElement>(`.step-cell[data-track="${trackId}"]`)[step];

  it('edit_05 beat sub label', async () => {
    await openPage();

    const first = byId('grid-container').firstElementChild as HTMLElement;
    expect(first.innerText).toBe('BEAT/SUB');
    expect(first.style.gridColumn).toBe('1');
    expect(first.style.gridRow).toBe('1');
  });

  it('edit_06 hit mark', async () => {
    await openPage();
    await selectPreset('factory:rock');

    expect(cell(1, 0).classList.contains('active')).toBe(true);
    expect(cell(1, 0).innerText).toBe('●');
    expect(cell(1, 1).innerText).toBe('');
  });

  it('edit_07 accent mark', async () => {
    await openPage();

    expect(cell(0, 0).classList.contains('accent')).toBe(true);
    expect(cell(0, 0).innerText).toBe('▲');
    expect(cell(0, 4).innerText).toBe('●');

    cell(0, 1).click(); // Off to hit
    cell(0, 1).click(); // Hit to accent
    expect(cell(0, 1).innerText).toBe('▲');
  });

  it('edit_08 beat spacer', async () => {
    await openPage();

    const columns = byId('grid-container').style.gridTemplateColumns.split(' ');
    expect(columns.filter(column => column === '0.5rem')).toHaveLength(3);
    expect(columns.filter(column => column === '1fr')).toHaveLength(16);
    expect(columns.slice(0, 7)).toEqual(['auto', '1fr', '1fr', '1fr', '1fr', '0.5rem', '1fr']);
  });

  it('edit_09 sustain kept', async () => {
    await openPage();
    await selectPreset('factory:trainer_gallop');

    expect(cell(1, 1).classList.contains('sustain')).toBe(true); // Eighth of the gallop
    expect(cell(1, 1).innerText).toBe('');
    expect(cell(1, 2).classList.contains('sustain')).toBe(false);
  });

  const position = () => document.querySelector('.pattern-pos')?.textContent;

  it('edit_03 dot lit playing', async () => {
    await openPage();
    await clickPlay();
    expect(byId('sequencer-dot').classList.contains('lit')).toBe(true);
  });

  it('edit_04 dot unlit stopped', async () => {
    await openPage();
    expect(byId('sequencer-dot').classList.contains('lit')).toBe(false);

    await clickPlay();
    await clickPlay();
    expect(byId('sequencer-dot').classList.contains('lit')).toBe(false);
  });

  it('edit_10 pattern name', async () => {
    await openPage();
    await selectPreset('factory:rock');
    expect(byId('pattern-name').textContent).toBe('PAT: Rock Groove');

    byId('preset-name').value = 'My take';
    byId<HTMLButtonElement>('btn-save').click();
    await flush();
    expect(byId('pattern-name').textContent).toBe('PAT: My take');
  });

  it('edit_11 steps label', async () => {
    await openPage();
    expect(byId('pattern-steps').textContent).toBe('STEPS: 16/192');

    await selectPreset('factory:blues');
    expect(byId('pattern-steps').textContent).toBe('STEPS: 24/192');
  });

  it('edit_12 resolution label', async () => {
    await openPage();
    expect(document.querySelector('.pattern-bar')?.textContent).toContain('RESOLUTION: 1/16th');
  });

  it('edit_13 stopped position', async () => {
    await openPage();
    expect(position()).toBe('POS: BAR 01 · STEP 01');
  });

  it('edit_14 tick position', async () => {
    await openPage();
    await clickPlay();

    tick({ currentBpm: 120, beatIndex: 5 });
    expect(position()).toBe('POS: BAR 01 · STEP 06');
  });

  it('edit_15 bar count', async () => {
    await openPage();
    await clickPlay();

    tick({ currentBpm: 120, beatIndex: 0 });
    expect(position()).toBe('POS: BAR 01 · STEP 01');
    tick({ currentBpm: 120, beatIndex: 15 });
    tick({ currentBpm: 120, beatIndex: 0 });
    expect(position()).toBe('POS: BAR 02 · STEP 01');
    tick({ currentBpm: 120, beatIndex: 15 });
    tick({ currentBpm: 120, beatIndex: 0 });
    expect(position()).toBe('POS: BAR 03 · STEP 01');
  });

  it('edge_02 steps follow', async () => {
    await openPage();
    await clickPlay();

    byId('time-sig-num').value = '3';
    byId('time-sig-num').dispatchEvent(new Event('change'));
    expect(byId('pattern-steps').textContent).toBe('STEPS: 12/192');
  });

  it('edge_03 stop resets position', async () => {
    await openPage();
    await clickPlay();
    tick({ currentBpm: 120, beatIndex: 15 });
    tick({ currentBpm: 120, beatIndex: 0 });
    tick({ currentBpm: 120, beatIndex: 5 });

    await clickPlay(); // Stop
    expect(position()).toBe('POS: BAR 01 · STEP 01');

    await clickPlay();
    tick({ currentBpm: 120, beatIndex: 0 });
    expect(position()).toBe('POS: BAR 01 · STEP 01');
  });

  const stepper = (id: string) => byId<HTMLButtonElement>(id).click();

  it('edit_17 slider scale', async () => {
    await openPage();
    await selectPreset('factory:metal');

    const labels = [...document.querySelectorAll('.slider-scale span')].map(label => label.textContent);
    expect(labels).toEqual(['40', '140', '240']);
  });

  it('edit_18 slider label follows', async () => {
    await openPage();

    byId('bpm-slider').value = '150';
    byId('bpm-slider').dispatchEvent(new Event('input'));
    expect(byId('bpm-slider-value').innerText).toBe('150');
  });

  it('edit_20 numerator stepper', async () => {
    await openPage();

    stepper('time-sig-num-up');
    expect(byId('time-sig-num').value).toBe('5');
    expect(byId('pattern-steps').textContent).toBe('STEPS: 20/192');
    expect(byId('panel-header-text').textContent).toContain('5/4');

    stepper('time-sig-num-down');
    expect(byId('time-sig-num').value).toBe('4');

    ['3', '2', '1', '1'].forEach(value => {
      stepper('time-sig-num-down');
      expect(byId('time-sig-num').value).toBe(value);
    });

    stepper('time-sig-den-up');
    stepper('time-sig-den-up'); // /16
    byId('time-sig-num').value = '16';
    stepper('time-sig-num-up');
    expect(byId('time-sig-num').value).toBe('16');
  });

  it('edit_21 denominator stepper', async () => {
    await openPage();

    const den = () => byId<HTMLSelectElement>('time-sig-den').value;
    stepper('time-sig-den-up');
    expect(den()).toBe('8');
    expect(byId('pattern-steps').textContent).toBe('STEPS: 8/192');
    stepper('time-sig-den-up');
    expect(den()).toBe('16');
    stepper('time-sig-den-up');
    expect(den()).toBe('16');
    stepper('time-sig-den-down');
    stepper('time-sig-den-down');
    expect(den()).toBe('4');
    stepper('time-sig-den-down');
    expect(den()).toBe('4');
  });

  it('edit_24 metalcore applied', async () => {
    await openPage();

    const grooves = byId<HTMLSelectElement>('groove-selector');
    expect([...grooves.options].map(option => option.text)).toContain('Metalcore Breakdown');
    grooves.value = 'factory:metalcore';
    grooves.dispatchEvent(new Event('change'));

    const hits = (trackId: number) => [...document.querySelectorAll(`.step-cell[data-track="${trackId}"]`)]
      .flatMap((step, index) => step.classList.contains('active') ? [index] : []);
    expect(hits(1)).toEqual([0, 3, 5, 8, 11, 13]);
    expect(hits(2)).toEqual([8]);
    expect(hits(3)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(byId('bpm-number').innerText).toBe('120');
    expect(byId('bpm-slider').value).toBe('120');
  });

  it('edit_25 trainer starts open', async () => {
    await openPage();

    expect(mockGsap.set).toHaveBeenCalledWith(byId('trainer-chevron'), { rotation: 180 });
    byId('trainer-toggle').click(); // The first click closes it
    expect(mockGsap.to.mock.calls.find(call => call[0] === byId('trainer-body'))?.[1]).toMatchObject({ height: 0 });
  });

  it('edit_26 trainer switch', async () => {
    await openPage();
    await clickPlay();

    const toggle = (checked: boolean) => {
      byId('trainer-enable').checked = checked;
      byId('trainer-enable').dispatchEvent(new Event('change'));
    };
    toggle(true);
    expect(lastCall('setTrainer')[0].enabled).toBe(true);
    toggle(false);
    expect(lastCall('setTrainer')[0].enabled).toBe(false);
  });

  it('edit_27 steady dot', async () => {
    await openPage();

    byId('trainer-enable').checked = true;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    expect(byId('trainer-dot').classList.contains('visible')).toBe(true);

    const css = fs.readFileSync(path.resolve(__dirname, '../src/ui/index.css'), 'utf8');
    expect(css).not.toMatch(/@keyframes|animation\s*:/);
    expect(mockGsap.fromTo.mock.calls.some(call => call[0] === byId('trainer-dot'))).toBe(false);
    expect(mockGsap.to.mock.calls.some(call => call[0] === byId('trainer-dot'))).toBe(false);
  });

  const toastShown = () => mockGsap.set.mock.calls.some(
    call => call[0] === byId('save-toast') && call[1].display === 'flex');

  it('edit_28 toast after edit', async () => {
    await openPage();
    await selectPreset('factory:rock');

    document.querySelector<HTMLElement>('.step-cell[data-track="1"]')!.click();
    expect(toastShown()).toBe(true);
    expect(byId('preset-name').value).toBe('Rock Groove');
  });

  it('edit_29 toast hidden', async () => {
    await openPage();
    await selectPreset('factory:rock');
    expect(toastShown()).toBe(false);

    const grooves = byId<HTMLSelectElement>('groove-selector');
    grooves.value = 'factory:rock';
    grooves.dispatchEvent(new Event('change'));
    mockGsap.set.mockClear();
    stepper('time-sig-den-down'); // Already at /4
    expect(toastShown()).toBe(false);
    expect(grooves.value).toBe('factory:rock');

    await openPage([storedPreset({ timeSignature: '1/4', measureLength: 4 })]);
    await selectPreset('user:stored');
    mockGsap.set.mockClear();
    stepper('time-sig-num-down'); // Already at 1
    expect(toastShown()).toBe(false);

    document.querySelector<HTMLElement>('.step-cell[data-track="1"]')!.click();
    expect(toastShown()).toBe(true);
    mockGsap.to.mockClear();
    await selectPreset('factory:rock'); // A load discards the edit
    expect(mockGsap.to.mock.calls.find(call => call[0] === byId('save-toast'))?.[1]).toMatchObject({ opacity: 0 });
  });

  it('edge_01 stepper limit', async () => {
    await openPage();
    const alertSpy = vi.fn();
    vi.stubGlobal('alert', alertSpy);

    byId('time-sig-num').value = '8';
    byId('time-sig-num').dispatchEvent(new Event('change'));
    stepper('time-sig-num-up'); // 9/4 needs 36 steps

    expect(alertSpy).toHaveBeenCalledWith('Time signature exceeds the maximum limit of 32 steps!');
    expect(byId('time-sig-num').value).toBe('8');
    expect(document.querySelectorAll('.step-cell[data-track="0"]')).toHaveLength(32);
  });

  const sentTo = (trackId: number) => lastTrackGrid(trackId);
  const realKick = [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0];
  const silence = new Array(16).fill(0);
  const pressMute = (trackId: number) => byId<HTMLButtonElement>(`mute-${trackId}`).click();
  const orbTweened = (trackId: number) => mockGsap.fromTo.mock.calls.some(call => call[0] === byId(`orb-${trackId}`));

  it('mute_02 mute silences', async () => {
    await openPage();
    await selectPreset('factory:rock');
    await clickPlay();

    pressMute(1);
    expect(sentTo(1)).toEqual(silence);
    expect(sentTo(3)).not.toEqual(silence);
    expect(byId('mute-1').getAttribute('aria-pressed')).toBe('true');
  });

  it('mute_03 unmute restores', async () => {
    await openPage();
    await selectPreset('factory:rock');
    await clickPlay();

    pressMute(1);
    pressMute(1);
    expect(sentTo(1)).toEqual(realKick);
    expect(byId('mute-1').getAttribute('aria-pressed')).toBe('false');
  });

  it('mute_07 row dimmed', async () => {
    await openPage();

    pressMute(1);
    const silencedTracks = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
      .filter(element => element.classList.contains('silenced')).map(element => element.dataset.track);
    expect(new Set(silencedTracks('.step-cell'))).toEqual(new Set(['1']));
    expect(silencedTracks('.track-label')).toEqual(['1']);
    expect(document.querySelectorAll('.step-cell.silenced')).toHaveLength(16);

    byId<HTMLButtonElement>('solo-2').click(); // Solo silences every other track
    expect(new Set(silencedTracks('.step-cell'))).toEqual(new Set(['0', '1', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']));
  });

  it('mute_08 orb still', async () => {
    await openPage();
    await clickPlay();
    pressMute(1);
    mockGsap.fromTo.mockClear();

    tick({ currentBpm: 120, beatIndex: 0, activeTrackIds: [1, 2] }); // Already in flight
    expect(orbTweened(1)).toBe(false);
    expect(orbTweened(2)).toBe(true);
  });

  it('mute_09 edit kept silent', async () => {
    await openPage();
    await selectPreset('factory:rock');
    await clickPlay();
    pressMute(1);

    document.querySelectorAll<HTMLElement>('.step-cell[data-track="1"]')[2].click();
    expect(sentTo(1)).toEqual(silence);

    pressMute(1);
    expect(sentTo(1)).toEqual([1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('mute_10 saves real grid', async () => {
    const stores = await openPage();
    await selectPreset('factory:rock');
    await clickPlay();
    pressMute(1);

    byId('preset-name').value = 'Muted take';
    byId<HTMLButtonElement>('btn-save').click();
    await flush();
    const saved = [...stores.presets.values()].find(preset => preset.name === 'Muted take');
    expect(saved.gridData[1]).toEqual(realKick);

    vi.stubGlobal('prompt', () => 'Muted groove');
    vi.stubGlobal('alert', vi.fn());
    byId<HTMLButtonElement>('btn-save-groove').click();
    await flush();
    const groove = [...stores.grooves.values()].find(item => item.name === 'Muted groove');
    expect(groove.gridData[1]).toEqual(realKick);
  });

  it('mute_11 survives load', async () => {
    await openPage();
    await clickPlay();
    pressMute(1);

    await selectPreset('factory:metal');
    expect(byId('mute-1').getAttribute('aria-pressed')).toBe('true');
    expect(sentTo(1)).toEqual(silence);
    expect(document.querySelector('.track-label[data-track="1"]')?.classList.contains('silenced')).toBe(true);

    byId<HTMLButtonElement>('solo-2').click();
    await selectPreset('factory:rock');
    expect(byId('solo-2').getAttribute('aria-pressed')).toBe('true');
    expect(sentTo(3)).toEqual(silence);

    const grooves = byId<HTMLSelectElement>('groove-selector');
    grooves.value = 'factory:metal';
    grooves.dispatchEvent(new Event('change'));
    expect(byId('solo-2').getAttribute('aria-pressed')).toBe('true');
    expect(byId('mute-1').getAttribute('aria-pressed')).toBe('true');
    expect(sentTo(3)).toEqual(silence);
  });

  it('mute_12 play sends empty', async () => {
    await openPage();
    await selectPreset('factory:rock');
    pressMute(1);

    await clickPlay();
    expect(sentTo(1)).toEqual(silence);
    expect(sentTo(3)).toEqual([1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]);
  });

  it('mute_13 reload clears', async () => {
    await openPage();
    pressMute(1);
    byId<HTMLButtonElement>('solo-2').click();

    await openPage();
    await selectPreset('factory:rock');
    await clickPlay();
    expect(byId('mute-1').getAttribute('aria-pressed')).toBe('false');
    expect(byId('solo-2').getAttribute('aria-pressed')).toBe('false');
    expect(sentTo(1)).toEqual(realKick);
  });

  it('edge_05 all muted continues', async () => {
    await openPage();
    vi.useFakeTimers();
    await clickPlay();
    [0, 1, 2, 3].forEach(pressMute);
    mockGsap.fromTo.mockClear();

    tick({ currentBpm: 120, beatIndex: 3 });
    vi.advanceTimersByTime(1000);
    expect(document.querySelector('.pattern-pos')?.textContent).toBe('POS: BAR 01 · STEP 04');
    expect(mockGsap.fromTo.mock.calls.some(call => call[0] === byId('clock-hand'))).toBe(true);
    expect(byId('editor-timer').innerText).toBe('00:00:01');
    expect(lastCall('stop')).toBeUndefined();
  });

  it('edge_06 groove stays silent', async () => {
    await openPage();
    await clickPlay();
    pressMute(1);

    const grooves = byId<HTMLSelectElement>('groove-selector');
    grooves.value = 'factory:rock';
    grooves.dispatchEvent(new Event('change'));
    expect(sentTo(1)).toEqual(silence);

    pressMute(1);
    expect(sentTo(1)).toEqual(realKick);
  });

  it('stad_02 ring order', async () => {
    await openPage();

    const arcs = [0, 1, 2, 3].map(trackId => {
      const slice = document.querySelector(`.clock-slice[data-track="${trackId}"]`)!;
      return [...slice.getAttribute('d')!.matchAll(/A ([\d.]+)/g)].map(match => Number(match[1]));
    });
    arcs.forEach(([outer, inner]) => expect(inner).toBeLessThan(outer));
    for (let ring = 1; ring < 4; ring++) {
      expect(arcs[ring][0]).toBeLessThan(arcs[ring - 1][1]); // A gap between rings
    }
  });

  it('stad_06 tempo format', async () => {
    await openPage();
    expect(byId('stadium-bpm').innerText).toBe('120.0');
    expect(byId('stadium-bpm').parentElement?.textContent).toContain('BPM');

    await clickPlay();
    tick({ currentBpm: 133.25 });
    expect(byId('stadium-bpm').innerText).toBe('133.3');
  });

  it('stad_07 trainer status', async () => {
    localStorage.removeItem('metrorig_view_mode');
    await openPage();

    await selectPreset('factory:trainer_calvagada_148_190');
    expect(byId('stadium-status').innerText).toBe('Trainer 148 → 190 BPM · +2 every 3 bars');
    expect(byId('stadium-status-dot').classList.contains('lit')).toBe(true);

    await selectPreset('factory:default'); // Off, then turned on by hand in the Editor
    byId('trainer-enable').checked = true;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    byId<HTMLButtonElement>('nav-stadium').click();
    expect(byId('stadium-status').innerText).toBe('Trainer 120 → 160 BPM · +5 every 4 bars');
    localStorage.removeItem('metrorig_view_mode');
  });

  it('stad_08 trainer off', async () => {
    await openPage();
    await selectPreset('factory:rock');
    expect(byId('stadium-status').innerText).toBe('Trainer Off');
    expect(byId('stadium-status-dot').classList.contains('lit')).toBe(false);
  });

  it('stad_07b trainer status shows the fields as typed', async () => {
    localStorage.removeItem('metrorig_view_mode');
    await openPage();
    await selectPreset('factory:default');

    byId('trainer-enable').checked = true;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    const type = (id: string, value: string) => {
      byId<HTMLInputElement>(id).value = value;
      byId(id).dispatchEvent(new Event('input'));
      byId(id).dispatchEvent(new Event('change'));
    };
    type('trainer-start', '080');
    type('trainer-val', '1.0');
    type('trainer-inc', '');
    byId<HTMLButtonElement>('nav-stadium').click();
    expect(byId('stadium-status').innerText).toBe('Trainer 080 → 160 BPM · + every 1.0 bars');
    localStorage.removeItem('metrorig_view_mode');
  });

  it('stad_10 orb pulse', async () => {
    await openPage();
    await clickPlay();
    mockGsap.fromTo.mockClear();

    tick({ currentBpm: 120, activeTrackIds: [2] });
    const tween = mockGsap.fromTo.mock.calls.find(call => call[0] === byId('orb-2'))!;
    expect(tween[1]).toEqual({ scale: 1.15 });
    expect(tween[2]).toMatchObject({ scale: 1.0, duration: 0.2 });
    expect(tween[1]).not.toHaveProperty('backgroundColor');
    expect(tween[2]).not.toHaveProperty('backgroundColor');
  });

  it('stad_11 orb inert', async () => {
    await openPage();
    await clickPlay();
    audioCalls.length = 0;
    mockGsap.fromTo.mockClear();

    [0, 1, 2, 3].forEach(trackId => byId(`orb-${trackId}`).click());
    expect(audioCalls).toHaveLength(0);
    expect(mockGsap.fromTo).not.toHaveBeenCalled();
    [0, 1, 2, 3].forEach(trackId => expect(byId(`mute-${trackId}`).getAttribute('aria-pressed')).toBe('false'));
  });

  it('stad_12 clock behaviours', async () => {
    await openPage();
    await selectPreset('factory:trainer_gallop');
    await clickPlay();
    mockGsap.fromTo.mockClear();

    const slices = [...document.querySelectorAll('.clock-slice[data-track="1"]')];
    expect(slices).toHaveLength(16);
    expect(slices[0].classList.contains('on')).toBe(true);
    expect(slices[1].classList.contains('sustain')).toBe(true);

    tick({ currentBpm: 120, beatIndex: 4 });
    expect(document.querySelector('.clock-label.active')?.textContent).toBe('2');
    const hand = mockGsap.fromTo.mock.calls.find(call => call[0] === byId('clock-hand'))!;
    expect(hand[1]).toMatchObject({ rotation: 90 });
    expect(hand[2]).toMatchObject({ rotation: 112.5 });
  });

  it('edge_04 stadium placeholder', async () => {
    await openPage();
    await selectPreset('factory:rock');

    const selector = byId<HTMLSelectElement>('stadium-preset-selector');
    expect(selector.options[selector.selectedIndex].text).toBe('Choose a speed trainer');
  });

  it('the Stadium routine selector loads a speed trainer and follows the header', async () => {
    await openPage();
    const routine = byId<HTMLSelectElement>('stadium-preset-selector');
    expect(routine.value).toBe('');

    routine.value = 'factory:trainer_110_135';
    routine.dispatchEvent(new Event('change'));
    await flush();
    expect(byId<HTMLSelectElement>('preset-selector').value).toBe('factory:trainer_110_135');
    expect(byId('stadium-bpm').innerText).toBe('110.0');

    await selectPreset('factory:trainer_69_110');
    expect(routine.value).toBe('factory:trainer_69_110');

    routine.value = '';
    routine.dispatchEvent(new Event('change'));
    await flush();
    expect(byId<HTMLSelectElement>('preset-selector').value).toBe('factory:trainer_69_110');
  });

  it('the Stadium play button plays, stops and lights while playing', async () => {
    await openPage();
    const play = byId<HTMLButtonElement>('btn-stadium-play');
    play.click();
    await flush();
    expect(play.classList.contains('playing')).toBe(true);
    expect(byId('btn-play').classList.contains('playing')).toBe(true);
    play.click();
    await flush();
    expect(play.classList.contains('playing')).toBe(false);
    expect(byId('btn-play').classList.contains('playing')).toBe(false);
  });

  it('stad_13 tempo follows slider and stop', async () => {
    await openPage();
    byId('bpm-slider').value = '150';
    byId('bpm-slider').dispatchEvent(new Event('input'));
    expect(byId('stadium-bpm').innerText).toBe('150.0');

    await clickPlay();
    tick({ currentBpm: 170 });
    expect(byId('stadium-bpm').innerText).toBe('170.0');
    await clickPlay(); // Stop
    expect(byId('stadium-bpm').innerText).toBe('150.0');
    expect(byId('bpm-number').innerText).toBe('150');
  });

  it('edit_30 header follows save', async () => {
    await openPage();
    await selectPreset('factory:rock');

    byId('preset-name').value = 'Take';
    byId<HTMLButtonElement>('btn-save').click();
    await flush();
    expect(byId('panel-header-text').textContent).toBe('Take  ·  4/4  ·  120 BPM');
  });

  it('edit_31 first click after save', async () => {
    await openPage();
    await selectPreset('factory:rock');
    await clickPlay();

    byId('preset-name').value = 'Take';
    byId<HTMLButtonElement>('btn-save').click();
    await flush();

    const target = document.querySelectorAll<HTMLElement>('.step-cell[data-track="1"]')[2];
    target.click();
    expect(document.querySelectorAll('.step-cell[data-track="1"]')[2].classList.contains('active')).toBe(true);
    expect(sentTo(1).slice(0, 3)).toEqual([1, 0, 1]);
  });
});

describe('Grooves Library', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (globalThis as any).indexedDB;
    localStorage.removeItem('metrorig_view_mode');
    mockGsap.to.mockClear();
    mockGsap.set.mockClear();
    mockGsap.fromTo.mockClear();
  });

  it('kit_06 failed sample stays local', async () => {
    const failure = new Error('404');
    mockLoadSample.mockReset();
    mockLoadSample.mockImplementation((sampleId: number) =>
      sampleId === 8 ? Promise.reject(failure) : Promise.resolve());
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await openPage();
    await clickPlay();

    expect(mockLoadSample.mock.calls.map(([id]) => id).sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(logged).toHaveBeenCalledWith('Failed to load /kit/china.wav:', failure);
    expect(calls('start')).toHaveLength(1);
    expect(byId('btn-play').classList.contains('playing')).toBe(true);
    await clickPlay();
  });

  const cell = (trackId: number, step: number) =>
    document.querySelectorAll<HTMLElement>(`.step-cell[data-track="${trackId}"]`)[step];

  // Clicks a cell and returns what it shows afterwards
  const stepThrough = (trackId: number) => {
    const seen = [];
    for (let i = 0; i < 4; i++) {
      cell(trackId, 1).click();
      seen.push([...cell(trackId, 1).classList].filter(name => ['active', 'accent', 'ghost'].includes(name)).join());
    }
    return seen;
  };

  it('edt_01 grid holds every track', async () => {
    await openPage();

    expect([...document.querySelectorAll('.track-label')].map(label => (label as HTMLElement).innerText)).toEqual([
      'Click', 'Kick', 'Snare', 'Hi-hat', 'Open Hat', 'Ride', 'Ride Bell', 'Crash', 'China',
      'High Tom', 'Mid Tom', 'Low Tom', 'Floor Tom',
    ]);
    expect(document.querySelectorAll('.step-cell')).toHaveLength(13 * 16);
  });

  it('dyn_02 drum cell cycle', async () => {
    await openPage();
    expect(stepThrough(8)).toEqual(['active', 'accent', 'ghost', '']);
  });

  it('dyn_03 click cell cycle', async () => {
    await openPage();
    expect(stepThrough(0)).toEqual(['active', 'accent', '', 'active']);
  });

  it('dyn_04 cell symbols', async () => {
    await openPage();
    const symbols = [];
    for (let i = 0; i < 3; i++) {
      cell(2, 1).click();
      symbols.push(cell(2, 1).innerText);
    }
    expect(symbols).toEqual(['●', '▲', '•']);
  });

  it('dyn_05 figure writes normal', async () => {
    await openPage();
    cell(9, 1).click();
    cell(9, 1).click(); // Accent, so the stamp must overwrite it

    [...document.querySelectorAll<HTMLElement>('.figure-btn')].find(btn => btn.innerText.startsWith('16ths'))!.click();
    cell(9, 0).click();

    expect([0, 1, 2, 3].map(step => cell(9, step).classList.contains('active'))).toEqual([true, true, true, true]);
  });

  it('dyn_06 dynamics survive save and load', async () => {
    const stores = await openPage();
    cell(1, 0).click();
    cell(1, 0).click();
    cell(2, 0).click();
    cell(2, 0).click();
    cell(2, 0).click();
    byId('preset-name').value = 'Dynamics';
    byId<HTMLButtonElement>('btn-save').click();
    await flush();

    const saved = [...stores.presets.values()].find(preset => preset.name === 'Dynamics');
    expect(saved.gridData[1][0]).toBe(2);
    expect(saved.gridData[2][0]).toBe(3);

    await selectPreset('factory:rock');
    await selectPreset(`user:${saved.id}`);
    expect(cell(1, 0).classList.contains('accent')).toBe(true);
    expect(cell(2, 0).classList.contains('ghost')).toBe(true);
  });

  it('edt_02 thirteen mix cards', async () => {
    await openPage();

    const cards = [...document.querySelectorAll<HTMLElement>('.track-mix-card')];
    expect(cards.map(card => card.querySelector('.track-mix-name')?.textContent)).toEqual([
      'CLICK', 'KICK', 'SNARE', 'HI-HAT', 'OPEN HAT', 'RIDE', 'RIDE BELL', 'CRASH', 'CHINA',
      'HIGH TOM', 'MID TOM', 'LOW TOM', 'FLOOR TOM',
    ]);
    const ids = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 10]; // Grid order, not id order
    cards.forEach((card, position) => {
      const trackId = ids[position];
      expect(card.dataset.track).toBe(String(trackId));
      expect(card.querySelector(`#mute-${trackId}`)?.textContent).toBe('M');
      expect(card.querySelector(`#solo-${trackId}`)?.textContent).toBe('S');
    });
  });

  it('edt_03 new track obeys mix', async () => {
    await openPage();
    cell(8, 0).click();
    await clickPlay();
    const china = () => lastTrackGrid(8)[0];
    expect(china()).toBe(1);

    byId<HTMLButtonElement>('mute-8').click();
    expect(byId('mute-8').getAttribute('aria-pressed')).toBe('true');
    expect(china()).toBe(0);
    expect(cell(8, 0).classList.contains('silenced')).toBe(true);

    byId<HTMLButtonElement>('solo-8').click();
    expect(china()).toBe(1); // A solo beats a mute, as on every other track
    expect(cell(1, 0).classList.contains('silenced')).toBe(true);
    await clickPlay();
  });

  it('edt_04 groove clears other tracks', async () => {
    await openPage();
    cell(7, 0).click();
    cell(1, 2).click();

    const grooves = byId<HTMLSelectElement>('groove-selector');
    grooves.value = 'factory:rock';
    grooves.dispatchEvent(new Event('change'));

    expect(cell(7, 0).classList.contains('active')).toBe(false);
    expect(cell(1, 2).classList.contains('active')).toBe(false);
    expect(cell(1, 0).classList.contains('active')).toBe(true);
    expect(cell(0, 0).classList.contains('accent')).toBe(true); // Click belongs to the meter, not the groove
    expect(cell(0, 4).classList.contains('active')).toBe(true);
  });

  it('edt_05 save groove keeps the kit', async () => {
    const stores = await openPage();
    cell(7, 0).click();
    cell(10, 3).click();
    cell(10, 3).click();
    vi.stubGlobal('prompt', vi.fn(() => 'Whole kit'));
    vi.stubGlobal('alert', vi.fn());
    byId<HTMLButtonElement>('btn-save-groove').click();
    await flush();

    const saved = [...stores.grooves.values()].find(groove => groove.name === 'Whole kit');
    expect(Object.keys(saved.gridData)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    expect(saved.gridData[7][0]).toBe(1);
    expect(saved.gridData[10][3]).toBe(2);
  });

  const orbPulsed = (group: number) => mockGsap.fromTo.mock.calls.some(call => call[0] === byId(`orb-${group}`));

  it('std_01 four group labels', async () => {
    await openPage();

    const labels = ['CLICK', 'KICK', 'SNARE/TOMS', 'CYMBALS'];
    expect([...document.querySelectorAll('.clock-legend span')].map(entry => entry.textContent)).toEqual(labels);
    expect([...document.querySelectorAll('.orb-name')].map(name => name.textContent)).toEqual(labels);
    expect(document.querySelectorAll('.orb')).toHaveLength(4);

    const rings = new Set([...document.querySelectorAll('.clock-slice')].map(slice => slice.getAttribute('data-track')));
    expect(rings).toEqual(new Set(['0', '1', '2', '3']));
  });

  it('std_04 ring lights for any track of its group', async () => {
    await openPage();
    const ringOn = (ring: number, step: number) =>
      document.querySelectorAll(`.clock-slice[data-track="${ring}"]`)[step].classList.contains('on');

    cell(10, 1).click(); // Floor Tom
    cell(8, 5).click(); // China
    expect(ringOn(2, 1)).toBe(true);
    expect(ringOn(3, 5)).toBe(true);
    expect(ringOn(3, 1)).toBe(false);
  });

  it('std_05 orb pulses for its group', async () => {
    await openPage();
    await clickPlay();
    mockGsap.fromTo.mockClear();

    tick({ currentBpm: 120, activeTrackIds: [9] }); // High Tom
    expect(orbPulsed(2)).toBe(true);
    expect(orbPulsed(3)).toBe(false);

    mockGsap.fromTo.mockClear();
    tick({ currentBpm: 120, activeTrackIds: [7] }); // Crash
    expect(orbPulsed(3)).toBe(true);
    expect(orbPulsed(2)).toBe(false);
    await clickPlay();
  });

  it('std_06 silenced group stays still', async () => {
    await openPage();
    await clickPlay();
    [2, 9, 10].forEach(trackId => byId<HTMLButtonElement>(`mute-${trackId}`).click());
    byId<HTMLButtonElement>('mute-3').click();
    mockGsap.fromTo.mockClear();

    tick({ currentBpm: 120, activeTrackIds: [2, 9, 10, 3, 7] }); // Already in flight
    expect(orbPulsed(2)).toBe(false);
    expect(orbPulsed(3)).toBe(true); // Crash is still audible, so its group pulses
    await clickPlay();
  });

  const openScreen = (name: 'editor' | 'stadium' | 'grooves') => byId<HTMLButtonElement>(`nav-${name}`).click();
  const shownScreens = () => ['editor-view', 'stadium-view', 'grooves-view'].filter(id => !byId(id).classList.contains('hidden'));

  it('nav_01 header links', async () => {
    await openPage();
    expect([...document.querySelectorAll('header nav button')].map(link => link.textContent)).toEqual(['Stadium', 'Editor', 'Grooves', 'Improv']);
  });

  it('nav_02 editor link', async () => {
    await openPage();
    openScreen('grooves');
    openScreen('editor');
    expect(shownScreens()).toEqual(['editor-view']);
  });

  it('nav_03 stadium link', async () => {
    await openPage();
    openScreen('stadium');
    expect(shownScreens()).toEqual(['stadium-view']);
  });

  it('nav_04 grooves link', async () => {
    await openPage();
    openScreen('grooves');
    expect(shownScreens()).toEqual(['grooves-view']);
  });

  it('nav_05 aria current', async () => {
    await openPage();
    const current = () => [...document.querySelectorAll('[aria-current]')].map(link => [link.textContent, link.getAttribute('aria-current')]);

    expect(current()).toEqual([['Stadium', 'page']]); // A first visit opens on Stadium (AD-030)
    openScreen('grooves');
    expect(current()).toEqual([['Grooves', 'page']]);
    openScreen('stadium');
    expect(current()).toEqual([['Stadium', 'page']]);
  });

  it('nav_06 no toggle no presets', async () => {
    await openPage();
    const header = document.querySelector('header')!;
    expect(byId('btn-toggle-view')).toBeNull();
    expect(header.textContent).not.toContain('GO TO');
    expect([...header.querySelectorAll('nav button')].map(link => link.textContent)).not.toContain('Presets');
  });

  it('nav_07 reload opens the last screen', async () => {
    await openPage();
    openScreen('grooves');
    await openPage();
    expect(shownScreens()).toEqual(['grooves-view']);
    expect(byId('nav-grooves').getAttribute('aria-current')).toBe('page');
  });

  it('nav_08 playback survives screen change', async () => {
    await openPage();
    await clickPlay();
    audioCalls.length = 0;

    openScreen('grooves');
    openScreen('stadium');
    openScreen('editor');

    expect(audioCalls).toEqual([]);
    expect(byId('btn-play').classList.contains('playing')).toBe(true);
    await clickPlay();
  });

  const cards = () => [...document.querySelectorAll<HTMLElement>('.song-card')];
  const genreTab = (name: string) => [...document.querySelectorAll<HTMLElement>('.genre-tab')].find(tab => tab.innerText === name)!;

  it('grv_01 tabs', async () => {
    await openPage();
    expect([...document.querySelectorAll<HTMLElement>('#grooves-view .genre-tab')].map(tab => tab.innerText))
      .toEqual(['All', 'Rock', 'Metal', 'Metalcore', 'Blues']);
  });

  it('grv_02 all shows sixteen', async () => {
    await openPage();
    openScreen('grooves');
    expect(genreTab('All').getAttribute('aria-pressed')).toBe('true');
    expect(cards()).toHaveLength(16);
  });

  it('grv_03 genre counts', async () => {
    await openPage();
    const shown = (name: string) => {
      genreTab(name).click();
      expect(genreTab(name).getAttribute('aria-pressed')).toBe('true');
      return cards().map(card => card.querySelector('.song-artist')?.textContent);
    };
    expect(shown('Rock')).toEqual(['AC/DC', 'AC/DC', 'Foo Fighters', 'Foo Fighters']);
    expect(shown('Metal')).toHaveLength(5);
    expect(new Set(shown('Metal'))).toEqual(new Set(['Iron Maiden', 'Metallica']));
    expect(new Set(shown('Metalcore'))).toEqual(new Set(['Bullet for My Valentine']));
    expect(shown('Metalcore')).toHaveLength(3);
    expect(shown('Blues')).toHaveLength(4);
    expect(new Set(shown('Blues'))).toEqual(new Set(['Eric Clapton', 'Cream (Eric Clapton)', 'B.B. King']));
    expect(shown('All')).toHaveLength(16);
  });

  it('grv_04 card fields', async () => {
    await openPage();
    const card = cards()[0];
    const field = (name: string) => card.querySelector(`.song-${name}`)?.textContent;
    expect([field('title'), field('artist'), field('section'), field('bpm'), field('meter')])
      .toEqual(['Back in Black', 'AC/DC', 'Verse', '94 BPM', '4/4']);
  });

  it('song_07 songs group', async () => {
    await openPage();
    const group = byId('group-songs') as unknown as HTMLOptGroupElement;
    expect((group as any).label).toBe('Songs');
    expect(group.children).toHaveLength(16);

    await selectPreset('song:song_enter_sandman');
    expect(byId('pattern-name').textContent).toBe('PAT: Enter Sandman');
    expect(byId('preset-selector').value).toBe('song:song_enter_sandman');

    await pressPlay('Cocaine'); // A card moves the selector too
    expect(byId('preset-selector').value).toBe('song:song_cocaine');
    await clickPlay();
  });

  it('song_08 save leaves catalog', async () => {
    const stores = await openPage();
    const { SONGS } = await import('../src/domain/songs');
    const original = structuredClone(SONGS);
    await selectPreset('song:song_battery');
    cell(8, 0).click();
    byId('preset-name').value = 'My Battery';
    byId<HTMLButtonElement>('btn-save').click();
    await flush();

    const saved = [...stores.presets.values()].find(preset => preset.name === 'My Battery');
    expect(saved.id).toMatch(/^user_/);
    expect(saved.gridData[8][0]).toBe(1);
    expect(saved.bpm).toBe(194);
    expect(SONGS).toEqual(original);
    expect(byId('preset-selector').value).toBe(`user:${saved.id}`);
  });

  const songButton = (title: string, selector: string) =>
    cards().find(card => card.querySelector('.song-title')?.textContent === title)!.querySelector<HTMLElement>(selector)!;
  const pressPlay = async (title: string) => {
    songButton(title, '.song-play').click();
    await flush();
  };

  it('grv_05 play stays on screen', async () => {
    await openPage();
    openScreen('grooves');
    await pressPlay('Enter Sandman');

    expect(byId('pattern-name').textContent).toBe('PAT: Enter Sandman');
    expect(calls('start')).toHaveLength(1);
    expect(byId('btn-play').classList.contains('playing')).toBe(true);
    expect(shownScreens()).toEqual(['grooves-view']);
    await clickPlay();
  });

  it('grv_06 playing mark', async () => {
    await openPage();
    expect(songButton('Battery', '.song-play').textContent).toBe('▶');
    await pressPlay('Battery');

    expect(songButton('Battery', '.song-play').textContent).toBe('■');
    expect(songButton('Cocaine', '.song-play').textContent).toBe('▶');

    genreTab('Metal').click(); // A redraw keeps the mark
    expect(songButton('Battery', '.song-play').textContent).toBe('■');

    await clickPlay(); // Stopping from the Editor clears it too
    expect(songButton('Battery', '.song-play').textContent).toBe('▶');
  });

  it('grv_07 stop keeps song', async () => {
    await openPage();
    await pressPlay('Cocaine');
    await pressPlay('Cocaine');

    expect(calls('stop')).toHaveLength(1);
    expect(byId('btn-play').classList.contains('playing')).toBe(false);
    expect(songButton('Cocaine', '.song-play').textContent).toBe('▶');
    expect(byId('pattern-name').textContent).toBe('PAT: Cocaine');
  });

  it('grv_08 switch during playback', async () => {
    await openPage();
    await pressPlay('Back in Black');
    await pressPlay('Master of Puppets');

    expect(calls('start')).toHaveLength(1);
    expect(calls('stop')).toHaveLength(0);
    expect(lastCall('setBpm')).toEqual([212]);
    expect(songButton('Master of Puppets', '.song-play').textContent).toBe('■');
    expect(songButton('Back in Black', '.song-play').textContent).toBe('▶');
    await clickPlay();
  });

  it('grv_08 switch while the kit still loads', async () => {
    await openPage();
    let kitReady = () => {};
    mockInit.mockImplementationOnce(() => new Promise<void>(resolve => { kitReady = resolve; }));

    await pressPlay('Back in Black');
    await pressPlay('Battery');
    kitReady();
    await flush();

    expect(calls('start')).toHaveLength(1);
    expect(calls('stop')).toHaveLength(0);
    expect(byId('pattern-name').textContent).toBe('PAT: Battery');
    expect(songButton('Battery', '.song-play').textContent).toBe('■');
    await clickPlay();
  });

  it('grv_11 asks before replacing edits', async () => {
    const asked = vi.fn(() => true);
    vi.stubGlobal('confirm', asked);
    await openPage();
    await pressPlay('Battery');
    await pressPlay('Battery');
    expect(asked).not.toHaveBeenCalled(); // Nothing was edited yet

    cell(1, 1).click();
    await pressPlay('Cocaine');
    expect(asked).toHaveBeenCalledOnce();
    expect(byId('pattern-name').textContent).toBe('PAT: Cocaine');

    cell(1, 1).click();
    await selectPreset('song:song_enter_sandman'); // The preset selector loads songs too
    expect(asked).toHaveBeenCalledTimes(2);
    expect(byId('pattern-name').textContent).toBe('PAT: Enter Sandman');
    await clickPlay();
  });

  it('grv_12 decline changes nothing', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false));
    await openPage();
    await pressPlay('Battery');
    openScreen('editor');
    cell(8, 1).click();
    openScreen('grooves');
    audioCalls.length = 0;

    await pressPlay('Cocaine');

    expect(byId('pattern-name').textContent).toBe('PAT: Battery');
    expect(cell(8, 1).classList.contains('active')).toBe(true);
    expect(audioCalls).toEqual([]);
    expect(byId('btn-play').classList.contains('playing')).toBe(true);
    expect(shownScreens()).toEqual(['grooves-view']);

    await selectPreset('song:song_cocaine'); // Declined in the preset selector as well
    expect(byId('pattern-name').textContent).toBe('PAT: Battery');
    expect(byId('preset-selector').value).toBe('song:song_battery');
    expect(cell(8, 1).classList.contains('active')).toBe(true);
    await clickPlay();
  });

  it('song_05 load replaces everything', async () => {
    await openPage();
    await selectPreset('factory:3_4'); // Another meter, so the song must replace it
    expect(byId('time-sig-num').value).toBe('3');
    byId('trainer-enable').checked = true;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    cell(7, 3).click();
    vi.stubGlobal('confirm', vi.fn(() => true));

    await pressPlay('Don\'t Need You');

    expect(byId('bpm-slider').value).toBe('154');
    expect(byId('time-sig-num').value).toBe('4');
    expect(byId('time-sig-den').value).toBe('4');
    expect(lastPattern().measureLength).toBe(16);
    expect(byId('trainer-enable').checked).toBe(false);
    expect(cell(7, 3).classList.contains('active')).toBe(false);
    expect(cell(1, 3).classList.contains('active')).toBe(true); // The chorus kick
    await clickPlay();
  });

  it('song_06 card matches tempo bus', async () => {
    await openPage();
    await pressPlay('The Trooper');

    expect(songButton('The Trooper', '.song-bpm').textContent).toBe(`${byId('bpm-number').innerText} BPM`);
    expect(byId('bpm-number').innerText).toBe('162');
    await clickPlay();
  });

  it('edt_06 an old preset loads through the page', async () => {
    const old = storedPreset();
    old.gridData[2][1] = 7;
    await openPage([old]);
    await selectPreset('user:stored');

    expect(document.querySelectorAll('.step-cell')).toHaveLength(13 * 16);
    expect(document.querySelectorAll('.step-cell[data-track="8"].active')).toHaveLength(0);
    expect(cell(2, 1).classList.contains('active')).toBe(true); // An unknown value reads as normal

    await clickPlay();
    const snare = lastTrackGrid(2);
    expect(snare[1]).toBe(1);
    expect(lastPattern().grids[10]).toBeDefined();
    await clickPlay();
  });

  it('edge_02 load keeps the mix', async () => {
    await openPage();
    byId<HTMLButtonElement>('solo-2').click();
    await pressPlay('Cocaine');

    expect(byId('solo-2').getAttribute('aria-pressed')).toBe('true');
    expect(cell(1, 0).classList.contains('silenced')).toBe(true);
    const kick = lastTrackGrid(1);
    expect(kick.every(value => value === 0)).toBe(true);
    await clickPlay();
  });

  it('grv_09 open in editor', async () => {
    await openPage();
    openScreen('grooves');
    songButton('Battery', '.song-open').click();
    await flush();

    expect(shownScreens()).toEqual(['editor-view']);
    expect(byId('nav-editor').getAttribute('aria-current')).toBe('page');
    expect(byId('pattern-name').textContent).toBe('PAT: Battery');
    expect(byId('btn-play').classList.contains('playing')).toBe(false);
  });

  it('grv_10 loaded song keeps edits', async () => {
    const asked = vi.fn(() => false);
    vi.stubGlobal('confirm', asked);
    await openPage();
    await pressPlay('Battery');
    cell(8, 1).click();
    openScreen('grooves');

    songButton('Battery', '.song-open').click();
    await flush();
    expect(shownScreens()).toEqual(['editor-view']);
    expect(cell(8, 1).classList.contains('active')).toBe(true);

    await pressPlay('Battery');
    await pressPlay('Battery');
    expect(cell(8, 1).classList.contains('active')).toBe(true);
    expect(asked).not.toHaveBeenCalled();
    await clickPlay();
  });

  it('grv_12 decline keeps the screen on open in editor', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false));
    await openPage();
    cell(1, 1).click();
    openScreen('grooves');

    songButton('Battery', '.song-open').click();
    await flush();
    expect(shownScreens()).toEqual(['grooves-view']);
    expect(byId('pattern-name').textContent).not.toContain('Battery');
  });
});

describe('Song Bars', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (globalThis as any).indexedDB;
    localStorage.removeItem('metrorig_view_mode');
    mockGsap.fromTo.mockClear();
  });

  const openSong = async (id = 'song_battery') => {
    const stores = await openPage();
    await selectPreset(`song:${id}`);
    return stores;
  };

  const barButtons = () => [...document.querySelectorAll<HTMLButtonElement>('#bar-selector .bar-btn')];

  const pressBar = (bar: number) => barButtons()[bar - 1].click();
  const pressedBars = () => barButtons().filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent);

  const cell = (trackId: number, step: number) =>
    document.querySelectorAll<HTMLElement>(`.step-cell[data-track="${trackId}"]`)[step];

  // What the grid shows for a track, as step values
  const shown = (trackId: number) => [...document.querySelectorAll<HTMLElement>(`.step-cell[data-track="${trackId}"]`)].map(element => {
    if (element.classList.contains('active')) return 1;
    if (element.classList.contains('accent')) return 2;
    return element.classList.contains('ghost') ? 3 : 0;
  });

  const battery = SONGS.find(song => song.id === 'song_battery')!;
  const barOf = (trackId: number, bar: number, song = battery) => (song.gridData[trackId] ?? new Array(64).fill(0)).slice((bar - 1) * 16, bar * 16);
  const backInBlack = SONGS.find(song => song.id === 'song_back_in_black')!; // Bar 4 is a fill

  it('edit_01 selector on four bars', async () => {
    await openSong();
    expect(byId('bar-selector').hidden).toBe(false);
    expect(barButtons().map(button => button.textContent)).toEqual(['1', '2', '3', '4']);
  });

  it('edit_02 no selector on one bar', async () => {
    await openSong();
    await selectPreset('factory:default');
    expect(byId('bar-selector').hidden).toBe(true);
  });

  it('edit_03 press shows the bar', async () => {
    await openSong();
    for (const bar of [3, 2, 4, 1]) {
      pressBar(bar);
      expect(pressedBars()).toEqual([String(bar)]);
      expect(shown(1)).toHaveLength(16);
      for (const trackId of [1, 2, 3, 4, 5, 7]) expect(shown(trackId), `track ${trackId} bar ${bar}`).toEqual(barOf(trackId, bar));
    }
  });

  it('edit_04 song loads on bar one', async () => {
    await openSong();
    pressBar(3);
    await selectPreset('song:song_cocaine');
    expect(pressedBars()).toEqual(['1']);
    await selectPreset('song:song_battery');
    expect(shown(1)).toEqual(barOf(1, 1));
  });

  it('edit_04 a song loaded during playback starts on bar one', async () => {
    await openSong();
    await clickPlay();
    tick({ currentBpm: 194, beatIndex: 32 });
    expect(pressedBars()).toEqual(['3']);

    await selectPreset('song:song_cocaine');
    expect(pressedBars()).toEqual(['1']);
    expect(calls('restartPattern')).toHaveLength(1);
    expect(calls('start')).toHaveLength(1); // The pulse goes on
    expect(calls('stop')).toHaveLength(0);
    // After the new song's atomic pattern commit, or the old steps would play on bar 1
    const methods = audioCalls.map(call => call.method);
    expect(methods.lastIndexOf('restartPattern')).toBeGreaterThan(methods.lastIndexOf('commitPattern'));
    await clickPlay();
  });

  it('edit_04 a stopped load and a 1-bar load leave the engine alone', async () => {
    await openSong();
    await selectPreset('song:song_cocaine');
    expect(calls('restartPattern')).toHaveLength(0);

    await clickPlay();
    await selectPreset('factory:default');
    expect(calls('restartPattern')).toHaveLength(0);
    await clickPlay();
  });

  it('edit_07 cell changes one bar', async () => {
    await openSong();
    await clickPlay();
    pressBar(3);
    const before = shown(10);
    cell(10, 5).click();
    expect(shown(10)).toEqual(before.map((value, step) => (step === 5 ? 1 : value)));

    for (const bar of [1, 2, 4]) {
      pressBar(bar);
      expect(shown(10), `bar ${bar}`).toEqual(barOf(10, bar));
    }
    const sent = [...calls('updateGrid').filter(([trackId]) => trackId === 10).at(-1)![1]];
    expect(sent).toEqual((battery.gridData[10] ?? new Array(64).fill(0)).map((value, step) => (step === 37 ? 1 : value)));
    await clickPlay();
  });

  it('edit_08 figure stays in the bar', async () => {
    await openSong();
    [...document.querySelectorAll<HTMLElement>('.figure-btn')].find(button => button.innerText.startsWith('16ths'))!.click();
    pressBar(2);
    cell(10, 4).click();
    expect(shown(10)).toEqual(barOf(10, 2).map((value, step) => (step >= 4 && step < 8 ? 1 : value)));

    for (const bar of [1, 3, 4]) {
      pressBar(bar);
      expect(shown(10), `bar ${bar}`).toEqual(barOf(10, bar));
    }
  });

  it('edit_05 follows the bar in play', async () => {
    await openSong();
    await clickPlay();
    for (const [beatIndex, bar] of [[0, 1], [15, 1], [16, 2], [32, 3], [48, 4], [63, 4], [0, 1]]) {
      tick({ currentBpm: 194, beatIndex });
      expect(pressedBars(), `step ${beatIndex}`).toEqual([String(bar)]);
      expect(shown(1), `step ${beatIndex}`).toEqual(barOf(1, bar));
    }
    await clickPlay();
  });

  it('edit_06 press during playback', async () => {
    await openSong();
    await clickPlay();
    tick({ currentBpm: 194, beatIndex: 0 });

    const sent = audioCalls.length;
    pressBar(3);
    expect(audioCalls.length).toBe(sent); // The sound does not change
    expect(shown(1)).toEqual(barOf(1, 3));

    tick({ currentBpm: 194, beatIndex: 1 });
    tick({ currentBpm: 194, beatIndex: 15 });
    expect(pressedBars()).toEqual(['3']); // It holds until the next bar starts

    tick({ currentBpm: 194, beatIndex: 16 });
    expect(pressedBars()).toEqual(['2']);
    expect(shown(1)).toEqual(barOf(1, 2));
    await clickPlay();
  });

  it('edit_05 a bar pressed while stopped gives way to Play', async () => {
    await openSong();
    pressBar(3);
    await clickPlay();
    expect(pressedBars()).toEqual(['1']);
    tick({ currentBpm: 194, beatIndex: 0 });
    tick({ currentBpm: 194, beatIndex: 5 });
    expect(pressedBars()).toEqual(['1']);
    expect(shown(1)).toEqual(barOf(1, 1));
    await clickPlay();
  });

  it('meter_01 the same time signature changes nothing', async () => {
    await openSong();
    const confirmSpy = vi.fn();
    vi.stubGlobal('confirm', confirmSpy);
    byId('time-sig-num').value = '04';
    byId('time-sig-num').dispatchEvent(new Event('change'));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(byId('pattern-steps').textContent).toBe('STEPS: 64/192');
    expect(byId('bar-selector').hidden).toBe(false);
  });

  it('a tick of the old pattern draws nothing after a load', async () => {
    await openSong();
    await clickPlay();
    tick({ currentBpm: 194, beatIndex: 32 });
    await selectPreset('factory:default');
    const click = shown(0);

    tick({ currentBpm: 194, beatIndex: 33 });
    expect(shown(0)).toEqual(click);
    expect(click.filter(Boolean)).toHaveLength(4);
    await clickPlay();
  });

  it('a tick waiting when the time signature changes draws nothing', async () => {
    await openSong();
    await clickPlay();
    vi.stubGlobal('confirm', vi.fn(() => true));
    vi.useFakeTimers();
    mockVisualDelay = 100;
    tick({ currentBpm: 194, beatIndex: 40 });
    stepNumeratorDown();
    vi.advanceTimersByTime(150);
    vi.useRealTimers();

    expect(shown(1)).toEqual(barOf(1, 1).slice(0, 12));
    await clickPlay();
  });

  it('the clock leaves the old bar when a preset loads during playback', async () => {
    await openSong();
    await clickPlay();
    tick({ currentBpm: 194, beatIndex: 48 });
    await selectPreset('song:song_back_in_black');
    expectClockShows(1, backInBlack);
    await clickPlay();
  });

  it('the clock leaves the old bar when the time signature changes during playback', async () => {
    await openSong('song_back_in_black');
    await clickPlay();
    tick({ currentBpm: 94, beatIndex: 48 });
    vi.stubGlobal('confirm', vi.fn(() => true));
    stepNumeratorDown();

    const kick = barOf(1, 1, backInBlack).slice(0, 12).map(value => value > 0);
    expect(ringHits(1)).toEqual(kick);
    await clickPlay();
  });

  it('edit_11 stop returns to bar one', async () => {
    await openSong();
    await clickPlay();
    tick({ currentBpm: 194, beatIndex: 40 });
    expect(pressedBars()).toEqual(['3']);
    await clickPlay();
    expect(pressedBars()).toEqual(['1']);
    expect(shown(1)).toEqual(barOf(1, 1));
  });

  it('edit_09 groove stays in the bar', async () => {
    await openSong();
    pressBar(2);
    const click = shown(0);
    const grooves = byId<HTMLSelectElement>('groove-selector');
    grooves.value = 'factory:rock';
    grooves.dispatchEvent(new Event('change'));

    const rock = shown(1);
    expect(rock).not.toEqual(barOf(1, 2));
    expect(rock.filter(Boolean).length).toBeGreaterThan(0);
    expect(shown(0)).toEqual(click); // Click belongs to the meter
    for (const bar of [1, 3, 4]) {
      pressBar(bar);
      expect(shown(1), `bar ${bar}`).toEqual(barOf(1, bar));
      expect(shown(7), `bar ${bar}`).toEqual(barOf(7, bar));
    }
    pressBar(2);
    expect(shown(1)).toEqual(rock);
    expect(shown(7)).toEqual(new Array(16).fill(0)); // A groove clears the other tracks of its bar
  });

  it('edit_10 save groove takes the bar', async () => {
    const stores = await openSong();
    pressBar(4);
    vi.stubGlobal('prompt', vi.fn(() => 'Battery fill'));
    vi.stubGlobal('alert', vi.fn());
    byId<HTMLButtonElement>('btn-save-groove').click();
    await flush();

    const saved = [...stores.grooves.values()].find(groove => groove.name === 'Battery fill');
    expect(saved.measureLength).toBe(16);
    expect(saved.gridData[1]).toEqual(barOf(1, 4));
    expect(saved.gridData[2]).toEqual(barOf(2, 4));
    expect(saved.gridData[0]).toBeUndefined();
  });

  const stepNumeratorDown = () => byId<HTMLButtonElement>('time-sig-num-down').click();

  it('meter_01 asks first', async () => {
    await openSong();
    const confirmSpy = vi.fn(() => {
      // Nothing has changed when the question appears
      expect(byId('pattern-steps').textContent).toBe('STEPS: 64/192');
      return false;
    });
    vi.stubGlobal('confirm', confirmSpy);

    stepNumeratorDown();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    byId<HTMLButtonElement>('time-sig-den-up').click();
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    byId('time-sig-num').value = '3';
    byId('time-sig-num').dispatchEvent(new Event('change'));
    expect(confirmSpy).toHaveBeenCalledTimes(3);
  });

  it('meter_02 accept keeps bar one', async () => {
    await openSong();
    await clickPlay();
    pressBar(3);
    vi.stubGlobal('confirm', vi.fn(() => true));
    stepNumeratorDown();

    expect(byId('pattern-steps').textContent).toBe('STEPS: 12/192');
    expect(shown(1)).toEqual(barOf(1, 1).slice(0, 12));
    expect(lastPattern().bars).toBe(1);
    expect(lastPattern().measureLength).toBe(12);
    expect(lastTrackGrid(1)).toEqual(barOf(1, 1).slice(0, 12));
    await clickPlay();
  });

  it('meter_02 keeps bar one whatever bar is on screen', async () => {
    await openSong('song_back_in_black');
    pressBar(4);
    expect(barOf(1, 4, backInBlack).slice(0, 12)).not.toEqual(barOf(1, 1, backInBlack).slice(0, 12));
    vi.stubGlobal('confirm', vi.fn(() => true));
    stepNumeratorDown();

    for (const trackId of [1, 2, 3, 4, 7]) expect(shown(trackId), `track ${trackId}`).toEqual(barOf(trackId, 1, backInBlack).slice(0, 12));
  });

  it('meter_02 a longer bar still starts from bar one', async () => {
    await openSong();
    vi.stubGlobal('confirm', vi.fn(() => true));
    byId<HTMLButtonElement>('time-sig-num-up').click();

    expect(byId('pattern-steps').textContent).toBe('STEPS: 20/192');
    expect(shown(1)).toEqual([...barOf(1, 1), 0, 0, 0, 0]);
  });

  it('meter_03 decline changes nothing', async () => {
    await openSong();
    vi.stubGlobal('confirm', vi.fn(() => false));
    stepNumeratorDown();

    expect(byId('time-sig-num').value).toBe('4');
    expect(byId('time-sig-den').value).toBe('4');
    expect(byId('pattern-steps').textContent).toBe('STEPS: 64/192');
    expect(byId('bar-selector').hidden).toBe(false);
    pressBar(4);
    expect(shown(1)).toEqual(barOf(1, 4));
  });

  it('meter_04 selector hides', async () => {
    await openSong();
    vi.stubGlobal('confirm', vi.fn(() => true));
    stepNumeratorDown();
    expect(byId('bar-selector').hidden).toBe(true);
  });

  it('count_06 limit of one bar', async () => {
    await openSong();
    const alertSpy = vi.fn();
    const confirmSpy = vi.fn();
    vi.stubGlobal('alert', alertSpy);
    vi.stubGlobal('confirm', confirmSpy);
    byId('time-sig-num').value = '10';
    byId('time-sig-num').dispatchEvent(new Event('change'));

    expect(alertSpy).toHaveBeenCalledWith('Time signature exceeds the maximum limit of 32 steps!');
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(byId('time-sig-num').value).toBe('4');
    expect(byId('pattern-steps').textContent).toBe('STEPS: 64/192');
  });

  it('edge_01 load during bar three', async () => {
    await openSong();
    await clickPlay();
    tick({ currentBpm: 194, beatIndex: 0 });
    tick({ currentBpm: 194, beatIndex: 16 });
    tick({ currentBpm: 194, beatIndex: 32 });
    await selectPreset('factory:default');
    expect(lastPattern().bars).toBe(1);
    expect(byId('bar-selector').hidden).toBe(true);

    tick({ currentBpm: 120, beatIndex: 0 });
    expect(byId('pattern-pos-value').textContent).toBe('BAR 04 · STEP 01');
    await clickPlay();
  });

  it('edge_02 edits in any bar ask', async () => {
    await openSong();
    pressBar(4);
    cell(10, 2).click();
    const confirmSpy = vi.fn(() => false);
    vi.stubGlobal('confirm', confirmSpy);

    byId<HTMLButtonElement>('nav-grooves').click();
    const card = [...document.querySelectorAll<HTMLElement>('.song-card')].find(element => element.textContent!.includes('Cocaine'))!;
    card.querySelector<HTMLButtonElement>('.song-open')!.click();
    await flush();

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(byId('pattern-name').textContent).toBe('PAT: Battery');
  });

  // The steps each ring lights, against what the song holds in that bar
  const ringHits = (ring: number) => [...document.querySelectorAll(`.clock-slice[data-track="${ring}"]`)].map(slice => slice.classList.contains('on'));
  const expectClockShows = (bar: number, song = battery) => {
    STADIUM_GROUPS.forEach(({ trackIds }, ring) => {
      const expected = Array.from({ length: 16 }, (_, step) => trackIds.some(trackId => barOf(trackId, bar, song)[step] > 0));
      if (ring > 0) expect(ringHits(ring), `ring ${ring} bar ${bar}`).toEqual(expected);
    });
  };

  it('clock_01 sixteen slices', async () => {
    await openSong();
    STADIUM_GROUPS.forEach((_, ring) => expect(ringHits(ring)).toHaveLength(16));
    expect([...document.querySelectorAll('.clock-label')].map(label => label.textContent)).toEqual(['1', '2', '3', '4']);
  });

  it('clock_02 bar in play', async () => {
    await openSong();
    await clickPlay();
    for (const [beatIndex, bar] of [[0, 1], [16, 2], [32, 3], [48, 4], [0, 1]]) {
      tick({ currentBpm: 194, beatIndex });
      expectClockShows(bar);
    }
    await clickPlay();
  });

  it('clock_03 changes on the first step', async () => {
    await openSong();
    await selectPreset('song:song_back_in_black');
    await clickPlay();
    expect(barOf(1, 3, backInBlack)).not.toEqual(barOf(1, 4, backInBlack));
    tick({ currentBpm: 94, beatIndex: 47 });
    expectClockShows(3, backInBlack);
    tick({ currentBpm: 94, beatIndex: 48 });
    expectClockShows(4, backInBlack);
    await clickPlay();
  });

  it('clock_03 waits for the sound', async () => {
    await openSong();
    await clickPlay();
    vi.useFakeTimers();
    mockVisualDelay = 100;
    tick({ currentBpm: 194, beatIndex: 47 });
    vi.advanceTimersByTime(150);
    tick({ currentBpm: 194, beatIndex: 48 });
    expectClockShows(3);
    vi.advanceTimersByTime(150);
    expectClockShows(4);
    vi.useRealTimers();
    await clickPlay();
  });

  it('clock_04 stopped shows bar one', async () => {
    await openSong();
    pressBar(3);
    expectClockShows(1);

    await clickPlay();
    tick({ currentBpm: 194, beatIndex: 40 });
    expectClockShows(3);
    await clickPlay();
    expectClockShows(1);
  });

  it('clock_04 a press during playback leaves the clock', async () => {
    await openSong();
    await clickPlay();
    tick({ currentBpm: 194, beatIndex: 16 });
    pressBar(4);
    expectClockShows(2);
    await clickPlay();
  });

  it('clock_05 orb pulses', async () => {
    await openSong();
    await clickPlay();
    mockGsap.fromTo.mockClear();
    tick({ currentBpm: 194, beatIndex: 53, activeTrackIds: [2] });
    expect(mockGsap.fromTo.mock.calls.some(call => call[0] === byId('orb-2'))).toBe(true);
    expect(mockGsap.fromTo.mock.calls.some(call => call[0] === byId('orb-1'))).toBe(false);
    await clickPlay();
  });

  it('the page holds a hidden selector of 4 bars', async () => {
    await openPage();
    expect(barButtons().map(button => button.textContent)).toEqual(['1', '2', '3', '4']);
    expect(byId('bar-selector').hidden).toBe(true);
  });

  it('sends the bar count with every pattern', async () => {
    await openSong();
    await clickPlay();
    expect(lastPattern().measureLength).toBe(16);
    expect(lastPattern().bars).toBe(4);
    expect(lastPattern().grids[1]).toHaveLength(64);

    await selectPreset('factory:default');
    expect(lastPattern().bars).toBe(1);
    await clickPlay();
  });

  it('count_03 position by bar', async () => {
    await openSong();
    await clickPlay();

    tick({ currentBpm: 194, beatIndex: 0 });
    expect(byId('pattern-pos-value').textContent).toBe('BAR 01 · STEP 01');
    tick({ currentBpm: 194, beatIndex: 15 });
    expect(byId('pattern-pos-value').textContent).toBe('BAR 01 · STEP 16');
    tick({ currentBpm: 194, beatIndex: 16 });
    expect(byId('pattern-pos-value').textContent).toBe('BAR 02 · STEP 01');
    tick({ currentBpm: 194, beatIndex: 37 });
    expect(byId('pattern-pos-value').textContent).toBe('BAR 02 · STEP 06');
    tick({ currentBpm: 194, beatIndex: 48 });
    tick({ currentBpm: 194, beatIndex: 0 }); // The pattern wraps, the count goes on
    expect(byId('pattern-pos-value').textContent).toBe('BAR 04 · STEP 01');
    await clickPlay();
  });

  it('count_04 steps over the limit', async () => {
    await openPage();
    expect(byId('pattern-steps').textContent).toBe('STEPS: 16/192');
    await selectPreset('song:song_battery');
    expect(byId('pattern-steps').textContent).toBe('STEPS: 64/192');
  });

  it('bars_07 saved song keeps four bars', async () => {
    const stores = await openSong();
    byId('preset-name').value = 'My Battery';
    byId<HTMLButtonElement>('btn-save').click();
    await flush();

    const saved = [...stores.presets.values()].find((preset: any) => preset.name === 'My Battery') as any;
    expect(saved.bars).toBe(4);
    for (const trackId of [1, 2, 3, 4, 5, 7]) expect(saved.gridData[trackId], `track ${trackId}`).toEqual(battery.gridData[trackId] ?? new Array(64).fill(0));

    await selectPreset('factory:default');
    await selectPreset(`user:${saved.id}`);
    expect(byId('pattern-steps').textContent).toBe('STEPS: 64/192');
    expect(byId('pattern-name').textContent).toBe('PAT: My Battery');
    for (const bar of [1, 2, 3, 4]) {
      pressBar(bar);
      for (const trackId of [1, 2, 3]) expect(shown(trackId), `track ${trackId} bar ${bar}`).toEqual(barOf(trackId, bar));
    }
  });
});

describe('House Kit', () => {
  const taken = () => mockLoadTake.mock.calls.map(([trackId, dynamic, take, url, trim]) => ({ trackId, dynamic, take, url, trim }));

  it('loads every take of each bank at its trim, and no bank piece as a single sample', async () => {
    mockLoadTake.mockReset();
    mockLoadTake.mockResolvedValue(undefined);
    mockLoadSample.mockClear();
    await openPage();
    await clickPlay();

    const loads = taken();
    expect(loads).toHaveLength(54);
    const bankIds = [1, 2, 9, 10, 11, 12];
    bankIds.forEach(trackId => {
      const own = loads.filter(load => load.trackId === trackId);
      expect(own, `track ${trackId}`).toHaveLength(9);
      expect(new Set(own.map(load => load.url)).size).toBe(9);
      const trim = TRACKS.find(track => track.id === trackId)!.bank!.trim;
      expect(trim).toBeGreaterThan(0);
      own.forEach(load => expect(load.trim).toBe(trim));
    });
    expect(loads.find(load => load.trackId === 2 && load.dynamic === 2 && load.take === 1)!.url).toBe('/kit/house/snare/crack-2.wav');
    expect(loads.find(load => load.trackId === 12 && load.dynamic === 1 && load.take === 0)!.url).toBe('/kit/house/tom-14/med-1.wav');
    expect(mockLoadSample.mock.calls.map(([id]) => id).filter(id => bankIds.includes(id))).toEqual([]);
    await clickPlay();
  });

  it('hk_12 logs a failed take', async () => {
    const failure = new Error('404');
    mockLoadTake.mockReset();
    mockLoadTake.mockImplementation((trackId: number, dynamic: number, take: number) =>
      trackId === 2 && dynamic === 1 && take === 1 ? Promise.reject(failure) : Promise.resolve());
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await openPage();
    await clickPlay();

    expect(logged).toHaveBeenCalledWith('Failed to load /kit/house/snare/hard-2.wav:', failure);
    expect(logged.mock.calls.filter(([message]) => String(message).startsWith('Failed to load'))).toHaveLength(1);
    expect(taken()).toHaveLength(54); // The other 53 takes were still requested
    expect(calls('start')).toHaveLength(1);
    expect(byId('btn-play').classList.contains('playing')).toBe(true);
    await clickPlay();
    logged.mockRestore();
    mockLoadTake.mockReset();
    mockLoadTake.mockResolvedValue(undefined);
  });

  const cell = (trackId: number, step: number) =>
    document.querySelectorAll<HTMLElement>(`.step-cell[data-track="${trackId}"]`)[step];
  const dynamicOf = (trackId: number, step: number) =>
    ['active', 'accent', 'ghost'].filter(name => cell(trackId, step).classList.contains(name)).join();
  const sentTo = (trackId: number) => lastTrackGrid(trackId);
  const orbPulsed = (group: number) => mockGsap.fromTo.mock.calls.some(call => call[0] === byId(`orb-${group}`));
  const NEW_TOMS = [11, 12];

  it('hk_15 rows follow the track order', async () => {
    await openPage();
    const rowOf = (element: HTMLElement) => Number(element.style.gridRow);
    const labels = [...document.querySelectorAll<HTMLElement>('.track-label')].sort((a, b) => rowOf(a) - rowOf(b));

    expect(labels.map(label => label.innerText)).toEqual([
      'Click', 'Kick', 'Snare', 'Hi-hat', 'Open Hat', 'Ride', 'Ride Bell', 'Crash', 'China',
      'High Tom', 'Mid Tom', 'Low Tom', 'Floor Tom',
    ]);
    expect(labels.map(rowOf)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    labels.forEach(label => {
      const cells = document.querySelectorAll<HTMLElement>(`.step-cell[data-track="${label.dataset.track}"]`);
      expect(cells).toHaveLength(16);
      cells.forEach(step => expect(rowOf(step), label.innerText).toBe(rowOf(label)));
    });
  });

  it('hk_17 thirteen rows and cards', async () => {
    await openPage();

    expect(document.querySelectorAll('.track-label')).toHaveLength(13);
    expect(document.querySelectorAll('.track-mix-card')).toHaveLength(13);
    expect(document.querySelectorAll('.step-cell')).toHaveLength(13 * 16);
    NEW_TOMS.forEach(trackId => {
      expect(document.querySelectorAll(`.step-cell[data-track="${trackId}"]`)).toHaveLength(16);
      expect(document.querySelector(`.track-mix-card[data-track="${trackId}"]`)).not.toBeNull();
    });
  });

  it('hk_18 new tom cells cycle and play', async () => {
    await openPage();

    for (const trackId of NEW_TOMS) {
      const seen = [];
      for (let i = 0; i < 4; i++) {
        cell(trackId, 1).click();
        seen.push(dynamicOf(trackId, 1));
      }
      expect(seen, `track ${trackId}`).toEqual(['active', 'accent', 'ghost', '']);
    }

    cell(11, 1).click(); // Normal
    cell(12, 2).click();
    cell(12, 2).click(); // Accent
    await clickPlay();
    expect(sentTo(11)[1]).toBe(1);
    expect(sentTo(12)[2]).toBe(2);
    await clickPlay();
  });

  it('hk_19 mute and solo the new toms', async () => {
    await openPage();
    cell(11, 0).click();
    cell(12, 0).click();
    await clickPlay();
    const silence = new Array(16).fill(0);
    expect(sentTo(11)[0]).toBe(1);

    byId<HTMLButtonElement>('mute-11').click();
    expect(sentTo(11)).toEqual(silence);
    expect(sentTo(12)[0]).toBe(1);
    expect(cell(11, 0).classList.contains('silenced')).toBe(true);
    byId<HTMLButtonElement>('mute-11').click();
    expect(sentTo(11)[0]).toBe(1);

    byId<HTMLButtonElement>('solo-12').click();
    expect(sentTo(12)[0]).toBe(1);
    expect(sentTo(11)).toEqual(silence);
    expect(cell(11, 0).classList.contains('silenced')).toBe(true);
    expect(cell(12, 0).classList.contains('silenced')).toBe(false);
    byId<HTMLButtonElement>('solo-12').click();

    byId<HTMLButtonElement>('mute-12').click();
    expect(sentTo(12)).toEqual(silence);
    expect(sentTo(11)[0]).toBe(1);
    expect(cell(12, 0).classList.contains('silenced')).toBe(true);
    byId<HTMLButtonElement>('mute-12').click();
    expect(sentTo(12)[0]).toBe(1);

    byId<HTMLButtonElement>('solo-11').click();
    expect(sentTo(11)[0]).toBe(1);
    expect(sentTo(12)).toEqual(silence);
    expect(cell(12, 0).classList.contains('silenced')).toBe(true);
    expect(cell(11, 0).classList.contains('silenced')).toBe(false);
    await clickPlay();
  });

  it('hk_21 new toms light the stadium group', async () => {
    await openPage();
    const ringOn = (step: number) => document.querySelectorAll(`.clock-slice[data-track="2"]`)[step].classList.contains('on');

    cell(11, 3).click();
    cell(12, 5).click();
    expect(ringOn(3)).toBe(true);
    expect(ringOn(5)).toBe(true);
    expect(ringOn(4)).toBe(false);

    await clickPlay();
    for (const trackId of NEW_TOMS) {
      mockGsap.fromTo.mockClear();
      tick({ currentBpm: 120, activeTrackIds: [trackId] });
      expect(orbPulsed(2), `track ${trackId}`).toBe(true);
      expect(orbPulsed(3)).toBe(false);
    }
    await clickPlay();
  });

  it('hk_31 footer credit', async () => {
    await openPage();
    const footer = document.querySelector('footer.status-bar')!;
    expect(footer.textContent).toContain('Kick, snare and toms: The House Kit by Better Mixes — thanks!');
    // The footer sits outside every screen, so it shows on all of them
    ['editor-view', 'stadium-view', 'grooves-view'].forEach(id => {
      expect(document.getElementById(id)!.contains(footer), id).toBe(false);
    });
    expect(footer.parentElement).toBe(document.getElementById('editor-view')!.parentElement);
  });

  it('hk_32 footer link', async () => {
    await openPage();
    const links = [...document.querySelectorAll<HTMLAnchorElement>('footer.status-bar a')];
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe('Better Mixes');
    expect(links[0].getAttribute('href')).toBe('https://www.youtube.com/@BetterMixes');
    expect(links[0].target).toBe('_blank');
    expect(links[0].rel).toContain('noopener');
  });
});

describe('Improv', () => {
  beforeEach(() => {
    for (const mock of [mockInit, mockLoadSample, mockLoadTake]) {
      mock.mockReset();
      mock.mockResolvedValue(undefined);
    }
  });

  afterEach(() => {
    delete (globalThis as any).indexedDB;
    localStorage.removeItem('metrorig_view_mode');
  });

  const clickChord = async (name: string) => {
    pressChord(name);
    await flush();
  };
  const openImprov = async () => {
    byId<HTMLButtonElement>('nav-improv').click();
    await flush();
  };
  const shownChord = () => byId('pad-status').textContent;
  const notice = () => (byId('pad-notice').hidden ? null : byId('pad-notice').textContent);
  // Resolves the engine start by hand
  const holdEngine = () => {
    let release!: () => void;
    mockInit.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    return () => release();
  };

  const shownScreens = () => ['editor-view', 'stadium-view', 'grooves-view', 'improv-view'].filter(id => !byId(id).classList.contains('hidden'));

  it('pad_30 link and title', async () => {
    await openPage();
    const links = [...document.querySelectorAll<HTMLButtonElement>('header nav button')];
    expect(links.map(link => link.textContent)).toEqual(['Stadium', 'Editor', 'Grooves', 'Improv']);
    expect(shownScreens()).toEqual(['stadium-view']); // A first visit opens on Stadium (AD-030)

    links[3].click();

    expect(shownScreens()).toEqual(['improv-view']);
    expect(links[3].getAttribute('aria-current')).toBe('page');
    expect(document.querySelector('#improv-view h1')?.textContent).toBe('Improv · Chord Pads');
  });

  it('pad_57 saved screen opens Improv', async () => {
    await openPage();
    byId<HTMLButtonElement>('nav-improv').click();
    expect(localStorage.getItem('metrorig_view_mode')).toBe('improv');

    await openPage();

    expect(shownScreens()).toEqual(['improv-view']);
    expect(byId('nav-improv').getAttribute('aria-current')).toBe('page');
  });

  it('pad_15 chord does not wait for the kit', async () => {
    mockLoadTake.mockImplementation(() => new Promise<void>(() => {})); // The kit never finishes
    await openPage();
    await clickPlay();
    expect(mockLoadTake).toHaveBeenCalled();
    expect(byId('btn-play').classList.contains('playing')).toBe(false);

    await openImprov();
    await clickChord('C7M(9)');

    expect(calls('padPlay')).toEqual([[[48, 52, 55, 59, 62], 0]]);
    expect(shownChord()).toBe('C7M(9) · C E G B D');
    expect(pressedChords()).toEqual(['C7M(9)']);
    expect(byId('btn-play').classList.contains('playing')).toBe(false);
  });

  it('pad_15 Improv starts the engine and leaves the kit alone', async () => {
    await openPage();
    expect(mockInit).not.toHaveBeenCalled();

    await openImprov();
    await clickChord('Cm7');

    expect(mockInit).toHaveBeenCalledTimes(1);
    expect(mockLoadTake).not.toHaveBeenCalled();
    expect(mockLoadSample).not.toHaveBeenCalled();
  });

  it('pad_15 the chord shows once the engine started', async () => {
    const release = holdEngine();
    await openPage();
    await openImprov();

    await clickChord('Cm7');
    expect(calls('padPlay')).toEqual([]);
    expect(shownChord()).toBe('No chord playing');
    expect(pressedChords()).toEqual([]);

    release();
    await flush();
    expect(calls('padPlay')).toEqual([[[48, 51, 55, 58], 0]]);
    expect(shownChord()).toBe('Cm7 · C Eb G Bb');
    expect(pressedChords()).toEqual(['Cm7']);
  });

  it('pad_15 the last click wins while the engine starts', async () => {
    const release = holdEngine();
    await openPage();
    await openImprov();

    await clickChord('Cm7');
    await clickChord('D');
    await clickChord('F7');
    release();
    await flush();

    expect(calls('padPlay')).toEqual([[[53, 57, 60, 63], 0]]);
    expect(pressedChords()).toEqual(['F7']);
  });

  it('pad_15 Play after Improv shares the engine and loads the kit', async () => {
    await openPage();
    await openImprov();
    await clickPlay();

    expect(mockInit).toHaveBeenCalledTimes(1);
    expect(mockLoadTake).toHaveBeenCalledTimes(54);
    expect(calls('start')).toHaveLength(1);
    expect(byId('btn-play').classList.contains('playing')).toBe(true);
    await clickPlay();
  });

  it('pad_16 engine failure', async () => {
    mockInit.mockRejectedValue(new Error('no audio'));
    await openPage();
    await openImprov();
    expect(notice()).toBe('Audio unavailable');

    await clickChord('C');
    expect(notice()).toBe('Audio unavailable');
    expect(shownChord()).toBe('No chord playing');
    expect(pressedChords()).toEqual([]);
    expect(calls('padPlay')).toEqual([]);

    // A later click retries
    mockInit.mockResolvedValue(undefined);
    await clickChord('C');
    expect(mockInit).toHaveBeenCalledTimes(3);
    expect(notice()).toBeNull();
    expect(shownChord()).toBe('C · C E G');
    expect(calls('padPlay')).toEqual([[[48, 52, 55], 0]]);
  });

  it('pad_56 resumes audio', async () => {
    const release = holdEngine();
    await openPage();
    await openImprov();
    expect(mockNode.resumeContext).not.toHaveBeenCalled();

    pressChord('C'); // No await: the browser only honours it within the click
    expect(mockNode.resumeContext).toHaveBeenCalledTimes(1);

    release();
    await flush();
    pressChord('D');
    expect(mockNode.resumeContext).toHaveBeenCalledTimes(2);
    await flush();
  });

  const stopPad = () => byId<HTMLButtonElement>('pad-stop').click();
  const dotLit = () => byId('nav-improv').querySelector('.status-dot')!.classList.contains('lit');
  // What the pad plays: loading a timbre's files changes nothing it sounds
  const SOUND_COMMANDS = ['padPlay', 'padStop', 'padVolume'];
  const padCommands = () => audioCalls.filter(call => SOUND_COMMANDS.includes(call.method));

  // A chord sounding, with the log cleared, for a path that must leave it alone
  const holdChord = async () => {
    await openPage();
    await openImprov();
    await clickChord('C7M(9)');
    audioCalls.length = 0;
  };
  const expectChordKept = () => {
    expect(padCommands()).toEqual([]);
    expect(shownChord()).toBe('C7M(9) · C E G B D');
    expect(pressedChords()).toEqual(['C7M(9)']);
    expect(dotLit()).toBe(true);
  };

  it('pad_32 shows the sounding chord', async () => {
    await openPage();
    await openImprov();

    await clickChord('C7M(9)');
    expect(shownChord()).toBe('C7M(9) · C E G B D');
    expect(pressedChords()).toEqual(['C7M(9)']);

    await clickChord('Ebm');
    expect(shownChord()).toBe('Ebm · Eb Gb Bb');
    expect(pressedChords()).toEqual(['Ebm']);
    expect(calls('padPlay')).toEqual([[[48, 52, 55, 59, 62], 0], [[51, 54, 58], 0]]);
    expect(calls('padStop')).toEqual([]);
  });

  it('pad_33 idle text', async () => {
    await openPage();
    await openImprov();
    expect(shownChord()).toBe('No chord playing');

    await clickChord('Cm7');
    await clickChord('Cm7'); // The sounding chord stops
    expect(shownChord()).toBe('No chord playing');
    expect(pressedChords()).toEqual([]);
    expect(calls('padStop')).toHaveLength(1);
    expect(calls('padPlay')).toHaveLength(1);

    await clickChord('Cm7'); // And starts again
    expect(shownChord()).toBe('Cm7 · C Eb G Bb');
    expect(calls('padPlay')).toHaveLength(2);
  });

  it('pad_35 stop button', async () => {
    await openPage();
    await openImprov();
    const stop = byId<HTMLButtonElement>('pad-stop');
    expect(stop.textContent).toBe('Stop');
    await clickChord('F7');

    stop.click();
    await flush();

    expect(calls('padStop')).toHaveLength(1);
    expect(calls('padPlay')).toHaveLength(1);
    expect(shownChord()).toBe('No chord playing');
    expect(pressedChords()).toEqual([]);

    await clickChord('F7'); // Stop left nothing behind for the click rule
    expect(shownChord()).toBe('F7 · F A C Eb');
    expect(calls('padPlay')).toHaveLength(2);
  });

  it('pad_36 stop disabled', async () => {
    await openPage();
    await openImprov();
    const stop = byId<HTMLButtonElement>('pad-stop');
    expect(stop.disabled).toBe(true);

    await clickChord('C');
    expect(stop.disabled).toBe(false);

    stopPad();
    expect(stop.disabled).toBe(true);

    await clickChord('C');
    await clickChord('C');
    expect(stop.disabled).toBe(true);
  });

  it('pad_40 link dot', async () => {
    await openPage();
    expect(dotLit()).toBe(false);
    await openImprov();
    expect(dotLit()).toBe(false);

    await clickChord('C');
    expect(dotLit()).toBe(true);
    for (const screen of ['editor', 'stadium', 'grooves', 'improv']) {
      byId<HTMLButtonElement>(`nav-${screen}`).click();
      await flush();
      expect(dotLit(), screen).toBe(true);
    }

    stopPad();
    expect(dotLit()).toBe(false);
  });

  it('pad_40 no dot when the engine fails', async () => {
    mockInit.mockRejectedValue(new Error('no audio'));
    await openPage();
    await openImprov();
    await clickChord('C');
    expect(dotLit()).toBe(false);
  });

  it('pad_24 transport sends no pad command', async () => {
    await holdChord();

    await clickPlay();
    expect(calls('start')).toHaveLength(1);
    expectChordKept();

    await clickPlay();
    expect(calls('stop')).toHaveLength(1);
    expectChordKept();

    byId<HTMLButtonElement>('btn-stadium-play').click();
    await flush();
    byId<HTMLButtonElement>('btn-stadium-play').click();
    await flush();
    expect(calls('stop')).toHaveLength(2);
    expectChordKept();
  });

  it('pad_25 loading a pattern sends no pad command', async () => {
    await holdChord();

    await selectPreset('factory:rock');
    expect(byId('pattern-name').textContent).toBe('PAT: Rock Groove');
    expectChordKept();

    await selectPreset(`song:${SONGS[0].id}`);
    expect(byId('pattern-name').textContent).toBe(`PAT: ${SONGS[0].title}`);
    expectChordKept();

    const grooves = byId<HTMLSelectElement>('groove-selector');
    grooves.value = 'factory:metal';
    grooves.dispatchEvent(new Event('change'));
    await flush();
    expectChordKept();
  });

  it('pad_26 screens send no pad command', async () => {
    await holdChord();

    for (const screen of ['editor', 'stadium', 'grooves', 'improv', 'editor', 'improv']) {
      byId<HTMLButtonElement>(`nav-${screen}`).click();
      await flush();
      expectChordKept();
    }
  });

  it('pad_45 opens silent', async () => {
    await holdChord();
    expect(localStorage.getItem('metrorig_view_mode')).toBe('improv');

    await openPage(); // A reload on the saved screen, after a chord sounded
    await flush();

    expect(calls('padPlay')).toEqual([]);
    expect(calls('padStop')).toEqual([]);
    expect(shownChord()).toBe('No chord playing');
    expect(pressedChords()).toEqual([]);
    expect(dotLit()).toBe(false);
    expect(mockNode.resumeContext).not.toHaveBeenCalled();

    byId<HTMLButtonElement>('nav-editor').click();
    await openPage();
    expect(calls('padPlay')).toEqual([]);
    expect(dotLit()).toBe(false);
  });

  const volumeSlider = () => byId('pad-volume');
  const moveVolume = (value: string) => {
    volumeSlider().value = value;
    volumeSlider().dispatchEvent(new Event('input'));
  };

  afterEach(() => localStorage.removeItem('metrorig_pad_volume'));

  it('pad_42 volume control', async () => {
    await openPage();
    await openImprov();
    expect(document.querySelectorAll('#improv-view input[type="range"]')).toHaveLength(1);
    expect([...document.querySelectorAll('#improv-view button')].filter(button => button.textContent === 'Stop')).toHaveLength(1);
    expect(document.querySelector<HTMLLabelElement>('label[for="pad-volume"]')?.textContent).toBe('Volume');
    expect(volumeSlider().min).toBe('0');
    expect(volumeSlider().max).toBe('100');
    await clickChord('C');
    audioCalls.length = 0;

    moveVolume('30');
    moveVolume('0');
    moveVolume('100');

    // Nothing but the pad's level moves: no drum, tempo or chord message
    expect(audioCalls).toEqual([
      { method: 'padVolume', args: [0.3] },
      { method: 'padVolume', args: [0] },
      { method: 'padVolume', args: [1] },
    ]);
    expect(byId('pad-volume-value').textContent).toBe('100');
    expect(shownChord()).toBe('C · C E G');
  });

  it('pad_43 remembers the volume', async () => {
    await openPage();
    await openImprov();
    expect(volumeSlider().value).toBe('70');
    moveVolume('30');
    expect(localStorage.getItem('metrorig_pad_volume')).toBe('30');

    await openPage(); // A reload on Improv: the engine takes 30 before any chord

    expect(volumeSlider().value).toBe('30');
    expect(byId('pad-volume-value').textContent).toBe('30');
    expect(calls('padVolume')).toEqual([[0.3]]);
    expect(calls('padPlay')).toEqual([]);
    await clickChord('C');
    expect(padCommands().map(call => call.method)).toEqual(['padVolume', 'padPlay']);
  });

  it('pad_43 sends the stored volume when Play starts the engine', async () => {
    localStorage.setItem('metrorig_pad_volume', '30');
    await openPage();
    expect(calls('padVolume')).toEqual([]);

    await clickPlay();

    expect(calls('padVolume')).toEqual([[0.3]]);
    await clickPlay();
  });

  it('pad_43 a volume moved while the engine starts reaches it', async () => {
    const release = holdEngine();
    await openPage();
    await openImprov();
    moveVolume('30');

    release();
    await flush();

    expect(lastCall('padVolume')).toEqual([0.3]);
  });

  it('pad_43 an invalid stored volume falls back to 70', async () => {
    for (const stored of ['abc', '101', '-1', '']) {
      localStorage.setItem('metrorig_pad_volume', stored);
      await openPage();
      await openImprov();
      expect(volumeSlider().value, stored).toBe('70');
      expect(calls('padVolume'), stored).toEqual([[0.7]]);
      localStorage.removeItem('metrorig_view_mode');
    }
  });

  const BANK_URLS = ['C3', 'Fs3', 'C4', 'Fs4', 'C5'].map(note => `/pads/choir/${note}.flac`);
  const loadedUrls = () => mockPadLoad.mock.calls.map(([, , url]) => url);
  const failFiles = (urls: string[]) => mockPadLoad.mockImplementation((_timbre: number, _key: number, url: string) =>
    urls.includes(url) ? Promise.reject(new Error('404')) : Promise.resolve());

  beforeEach(() => {
    mockPadLoad.mockReset();
    mockPadLoad.mockResolvedValue(undefined);
  });

  it('pad_46 loads on first open', async () => {
    await openPage();
    await openImprov();

    expect(loadedUrls()).toEqual(BANK_URLS);
    expect(mockPadLoad.mock.calls[0]).toEqual([0, 48, '/pads/choir/C3.flac', 119520, 299519]);
    expect(mockPadLoad.mock.calls[4]).toEqual([0, 72, '/pads/choir/C5.flac', 119520, 299519]);
    expect(notice()).toBeNull();
    expect(calls('padPlay')).toEqual([]);
    expect(mockLoadTake).not.toHaveBeenCalled();

    byId<HTMLButtonElement>('nav-editor').click();
    await openImprov();
    expect(mockPadLoad).toHaveBeenCalledTimes(5); // Nothing failed, so nothing is fetched again
  });

  it('tim_30 brackets each load, so its files reach the notes once all have come or failed', async () => {
    mockPadLoad.mockImplementation((_timbre: number, _key: number, url: string) => {
      audioCalls.push({ method: 'padLoad', args: [url] });
      return url === BANK_URLS[1] ? Promise.reject(new Error('404')) : Promise.resolve();
    });
    const loadCalls = () => audioCalls
      .filter(call => call.method.startsWith('padLoad'))
      .map(call => call.method === 'padLoad' ? call.args[0] : `${call.method} ${call.args[0]}`);
    await openPage();
    await openImprov();
    expect(loadCalls()).toEqual(['padLoadBegin 0', ...BANK_URLS, 'padLoadEnd 0']);

    byId<HTMLButtonElement>('nav-editor').click();
    await openImprov(); // The retry of the failed file is bracketed too (TIM-35)
    expect(loadCalls()).toEqual(['padLoadBegin 0', ...BANK_URLS, 'padLoadEnd 0', 'padLoadBegin 0', BANK_URLS[1], 'padLoadEnd 0']);
  });

  it('pad_46 each file awaits the last, and a chord does not wait for them', async () => {
    const finish: (() => void)[] = [];
    mockPadLoad.mockImplementation(() => new Promise<void>(resolve => finish.push(resolve)));
    await openPage();
    await openImprov();
    expect(mockPadLoad).toHaveBeenCalledTimes(1);

    await clickChord('C');
    expect(shownChord()).toBe('C · C E G'); // The synth covers the load (PAD-48)

    finish[0]();
    await flush();
    expect(mockPadLoad).toHaveBeenCalledTimes(2);

    byId<HTMLButtonElement>('nav-editor').click();
    await openImprov(); // A second visit during the load starts no second one
    expect(mockPadLoad).toHaveBeenCalledTimes(2);

    for (let index = 1; index < 5; index++) {
      finish[index]();
      await flush();
    }
    expect(loadedUrls()).toEqual(BANK_URLS);
  });

  it('pad_46 loads after the engine, and a failed engine loads on the next visit', async () => {
    mockInit.mockRejectedValueOnce(new Error('no audio'));
    await openPage();
    await openImprov();
    expect(mockPadLoad).not.toHaveBeenCalled();
    expect(notice()).toBe('Audio unavailable');

    byId<HTMLButtonElement>('nav-editor').click();
    await openImprov();

    expect(notice()).toBeNull();
    expect(loadedUrls()).toEqual(BANK_URLS);
  });

  it('pad_47 loads nothing before', async () => {
    await openPage();
    for (const screen of ['stadium', 'grooves', 'editor']) {
      byId<HTMLButtonElement>(`nav-${screen}`).click();
      await flush();
    }
    await clickPlay();
    await clickPlay();

    expect(mockLoadTake).toHaveBeenCalled(); // The kit loaded, the bank did not
    expect(mockPadLoad).not.toHaveBeenCalled();
  });

  it('pad_50 logs a failed file', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('404');
    mockPadLoad.mockImplementation((_timbre: number, _key: number, url: string) =>
      url === '/pads/choir/C3.flac' ? Promise.reject(failure) : Promise.resolve());
    await openPage();
    await openImprov();

    expect(logged).toHaveBeenCalledWith('Failed to load /pads/choir/C3.flac:', failure);
    expect(logged.mock.calls.filter(([message]) => String(message).startsWith('Failed to load'))).toHaveLength(1);
    expect(loadedUrls()).toEqual(BANK_URLS); // The other 4 were still requested
    logged.mockRestore();
  });

  it('pad_51 failure notices', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    failFiles(BANK_URLS.slice(0, 4));
    await openPage();
    await openImprov();
    expect(notice()).toBe('Some samples unavailable');

    localStorage.removeItem('metrorig_view_mode');
    failFiles(BANK_URLS.slice(4));
    await openPage();
    await openImprov();
    expect(notice()).toBe('Some samples unavailable');

    localStorage.removeItem('metrorig_view_mode');
    failFiles(BANK_URLS);
    await openPage();
    expect(notice()).toBeNull(); // Not before a load failed
    await openImprov();
    expect(notice()).toBe('Samples unavailable · synth only');

    await clickChord('C'); // The synth plays on
    expect(shownChord()).toBe('C · C E G');
    expect(notice()).toBe('Samples unavailable · synth only');
    logged.mockRestore();
  });

  it('pad_53 retries failed files', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    failFiles(BANK_URLS);
    await openPage();
    await openImprov();
    expect(notice()).toBe('Samples unavailable · synth only');

    // Three come back: only the 5 that failed are asked for, and two still fail
    mockPadLoad.mockClear();
    failFiles(BANK_URLS.slice(2, 4));
    byId<HTMLButtonElement>('nav-editor').click();
    await openImprov();
    expect(loadedUrls()).toEqual(BANK_URLS);
    expect(notice()).toBe('Some samples unavailable');

    mockPadLoad.mockClear();
    failFiles([]);
    byId<HTMLButtonElement>('nav-editor').click();
    await openImprov();
    expect(loadedUrls()).toEqual(BANK_URLS.slice(2, 4));
    expect(notice()).toBeNull();

    mockPadLoad.mockClear();
    byId<HTMLButtonElement>('nav-editor').click();
    await openImprov();
    expect(mockPadLoad).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it('pad_57 saved screen', async () => {
    localStorage.setItem('metrorig_view_mode', 'improv');
    await openPage();

    expect(byId('improv-view').classList.contains('hidden')).toBe(false);
    expect(mockInit).toHaveBeenCalledTimes(1);
    expect(loadedUrls()).toEqual(BANK_URLS);
    expect(calls('padPlay')).toEqual([]);
    expect(calls('padStop')).toEqual([]);
    expect(shownChord()).toBe('No chord playing');
    expect(mockNode.resumeContext).not.toHaveBeenCalled();
    expect(mockLoadTake).not.toHaveBeenCalled();
    expect(mockLoadSample).not.toHaveBeenCalled();
  });
});

describe('Timbres', () => {
  beforeEach(() => {
    for (const mock of [mockInit, mockLoadSample, mockLoadTake, mockPadLoad]) {
      mock.mockReset();
      mock.mockResolvedValue(undefined);
    }
  });

  afterEach(() => {
    delete (globalThis as any).indexedDB;
    localStorage.removeItem('metrorig_view_mode');
    localStorage.removeItem('metrorig_pad_timbre');
  });

  const timbreSelect = () => byId<HTMLSelectElement>('pad-timbre');
  const shownTimbre = () => timbreSelect().selectedOptions[0].textContent;
  const openImprov = async () => {
    byId<HTMLButtonElement>('nav-improv').click();
    await flush();
  };
  const clickChord = async (name: string) => {
    pressChord(name);
    await flush();
  };
  const pickTimbre = async (name: string) => {
    timbreSelect().value = name;
    timbreSelect().dispatchEvent(new Event('change'));
    await flush();
  };
  const stopPad = async () => {
    byId<HTMLButtonElement>('pad-stop').click();
    await flush();
  };
  const shownChord = () => byId('pad-status').textContent;
  const chordCommands = () => audioCalls.filter(call => call.method === 'padPlay' || call.method === 'padStop');

  it('tim_01 select lists the timbres', async () => {
    await openPage();
    await openImprov();

    expect(document.querySelectorAll('#improv-view select')).toHaveLength(1);
    expect(document.querySelector<HTMLLabelElement>('label[for="pad-timbre"]')?.textContent).toBe('Timbre');
    expect([...timbreSelect().options].map(option => option.textContent)).toEqual(['Choir', 'New Age', 'Orchestra', 'Sweep', 'Analog']);
  });

  it('tim_02 starts on Choir', async () => {
    await openPage();
    expect(shownTimbre()).toBe('Choir');

    for (const stored of ['Bowed', '', '2']) {
      localStorage.setItem('metrorig_pad_timbre', stored);
      await openPage();
      expect(shownTimbre(), stored).toBe('Choir');
    }
  });

  it('tim_03 replays the chord in the new timbre', async () => {
    await openPage();
    await openImprov();
    await clickChord('Am7');
    expect(calls('padPlay')).toEqual([[[45, 48, 52, 55], 0]]);
    audioCalls.length = 0;

    await pickTimbre('Sweep');
    expect(chordCommands()).toEqual([{ method: 'padPlay', args: [[45, 48, 52, 55], 3] }]);

    await pickTimbre('Orchestra'); // The same chord, with the bass this timbre adds
    expect(lastCall('padPlay')).toEqual([[21, 33, 45, 48, 52, 55], 2]);

    await pickTimbre('Analog');
    await pickTimbre('New Age'); // Fast picks: the engine settles on the last message it took
    expect(lastCall('padPlay')).toEqual([[45, 48, 52, 55], 1]);

    expect(calls('padStop')).toEqual([]);
    expect(shownChord()).toBe('Am7 · A C E G');
    expect(pressedChords()).toEqual(['Am7']);
  });

  it('tim_04 silent until the next chord', async () => {
    await openPage();
    await openImprov();

    await pickTimbre('Sweep');
    expect(chordCommands()).toEqual([]);
    expect(shownChord()).toBe('No chord playing');
    expect(pressedChords()).toEqual([]);

    await clickChord('C7M(9)');
    expect(chordCommands()).toEqual([{ method: 'padPlay', args: [[48, 52, 55, 59, 62], 3] }]);
  });

  it('tim_04 a chord waiting for the engine takes the timbre picked meanwhile', async () => {
    let release!: () => void;
    mockInit.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    await openPage();
    await openImprov();
    await clickChord('Cm7');

    await pickTimbre('Sweep');
    expect(chordCommands()).toEqual([]);

    release();
    await flush();
    expect(chordCommands()).toEqual([{ method: 'padPlay', args: [[48, 51, 55, 58], 3] }]);
    expect(shownChord()).toBe('Cm7 · C Eb G Bb');
  });

  it('tim_06 remembers the timbre', async () => {
    await openPage();
    await openImprov();
    await pickTimbre('Sweep');
    expect(localStorage.getItem('metrorig_pad_timbre')).toBe('Sweep');

    await openPage(); // A reload, and the next chord takes the timbre without a pick
    await openImprov();
    expect(shownTimbre()).toBe('Sweep');

    await clickChord('C');
    expect(calls('padPlay')).toEqual([[[48, 52, 55], 3]]);
  });

  it('tim_08 opens silent', async () => {
    localStorage.setItem('metrorig_pad_timbre', 'Orchestra');
    localStorage.setItem('metrorig_view_mode', 'improv');

    await openPage();

    expect(shownTimbre()).toBe('Orchestra');
    expect(chordCommands()).toEqual([]);
    expect(shownChord()).toBe('No chord playing');
    expect(pressedChords()).toEqual([]);
    expect(mockNode.resumeContext).not.toHaveBeenCalled();
  });

  it('tim_42 pick during a fade', async () => {
    await openPage();
    await openImprov();
    await clickChord('Am7');
    await stopPad(); // The engine fades the chord out
    audioCalls.length = 0;

    await pickTimbre('Orchestra');
    expect(chordCommands()).toEqual([]); // Nothing reaches the fade, and no chord returns
    expect(shownChord()).toBe('No chord playing');

    await clickChord('Am7');
    expect(chordCommands()).toEqual([{ method: 'padPlay', args: [[21, 33, 45, 48, 52, 55], 2] }]);
  });

  const CHOIR_NOTES = ['C3', 'Fs3', 'C4', 'Fs4', 'C5'];
  const SWEEP_NOTES = ['Gs2', 'C3', 'E3', 'Gs3', 'C4', 'E4', 'Gs4', 'C5', 'E5'];
  const ORCHESTRA_NOTES = ['B0', 'Ds1', 'G1', 'B1', 'Ds2', 'G2', 'B2', 'Ds3', 'G3', 'B3', 'Ds4', 'G4', 'B4', 'Ds5'];
  const urlsOf = (folder: string, notes: string[]) => notes.map(note => `/pads/${folder}/${note}.flac`);
  const CHOIR_URLS = urlsOf('choir', CHOIR_NOTES);
  const SWEEP_URLS = urlsOf('sweep', SWEEP_NOTES);
  const ORCHESTRA_URLS = urlsOf('orchestra', ORCHESTRA_NOTES);
  const loadedUrls = () => mockPadLoad.mock.calls.map(([, , url]) => url);
  const failFiles = (urls: string[]) => mockPadLoad.mockImplementation((_timbre: number, _key: number, url: string) =>
    urls.includes(url) ? Promise.reject(new Error('404')) : Promise.resolve());
  const notice = () => (byId('pad-notice').hidden ? null : byId('pad-notice').textContent);
  const leaveAndReturn = async () => {
    byId<HTMLButtonElement>('nav-editor').click();
    await openImprov();
  };

  it('tim_26 loads the selected timbre', async () => {
    await openPage();
    await openImprov();
    expect(loadedUrls()).toEqual(CHOIR_URLS);

    localStorage.removeItem('metrorig_view_mode');
    localStorage.setItem('metrorig_pad_timbre', 'Sweep');
    mockPadLoad.mockClear();
    await openPage();
    expect(mockPadLoad).not.toHaveBeenCalled(); // Not before Improv opens

    await openImprov();
    expect(loadedUrls()).toEqual(SWEEP_URLS);
    expect(mockPadLoad.mock.calls[0]).toEqual([3, 44, '/pads/sweep/Gs2.flac', 27903, 329471]);
    expect(calls('padPlay')).toEqual([]);
  });

  it('tim_27 loads on first pick', async () => {
    await openPage();
    await openImprov();
    mockPadLoad.mockClear();

    await pickTimbre('Orchestra');

    expect(loadedUrls()).toEqual(ORCHESTRA_URLS);
    expect(mockPadLoad.mock.calls[0]).toEqual([2, 23, '/pads/orchestra/B0.flac', 0, 176400]);
    expect(mockPadLoad.mock.calls.every(([timbre]) => timbre === 2)).toBe(true);
    expect(chordCommands()).toEqual([]);
  });

  it('tim_27 a pick waits for the file in flight, so one file loads at a time', async () => {
    const finish: (() => void)[] = [];
    mockPadLoad.mockImplementation(() => new Promise<void>(resolve => finish.push(resolve)));
    await openPage();
    await openImprov();
    await pickTimbre('Sweep');
    expect(mockPadLoad).toHaveBeenCalledTimes(1);

    for (let index = 0; index < CHOIR_URLS.length + SWEEP_URLS.length; index++) {
      expect(mockPadLoad).toHaveBeenCalledTimes(index + 1);
      finish[index]();
      await flush();
    }
    expect(loadedUrls()).toEqual([...CHOIR_URLS, ...SWEEP_URLS]);
  });

  it('tim_27 a pick after the engine failed starts it and loads', async () => {
    mockInit.mockRejectedValueOnce(new Error('no audio'));
    await openPage();
    await openImprov();
    expect(notice()).toBe('Audio unavailable');

    await pickTimbre('Sweep');

    expect(notice()).toBeNull();
    expect(loadedUrls()).toEqual(SWEEP_URLS);
  });

  it('tim_28 fetches nothing again', async () => {
    await openPage();
    await openImprov();
    await pickTimbre('Sweep');
    mockPadLoad.mockClear();

    await pickTimbre('Choir');
    await pickTimbre('Sweep');
    await leaveAndReturn();

    expect(mockPadLoad).not.toHaveBeenCalled();
  });

  it('tim_28 a pick during its own load starts no second one', async () => {
    const finish: (() => void)[] = [];
    mockPadLoad.mockImplementation(() => new Promise<void>(resolve => finish.push(resolve)));
    await openPage();
    await openImprov();
    await pickTimbre('Sweep');
    await pickTimbre('Choir');
    await pickTimbre('Sweep');

    for (let index = 0; finish[index]; index++) {
      finish[index]();
      await flush();
    }

    expect(loadedUrls()).toEqual([...CHOIR_URLS, ...SWEEP_URLS]);
  });

  it('tim_29 Analog fetches nothing', async () => {
    localStorage.setItem('metrorig_pad_timbre', 'Analog');
    await openPage();
    await openImprov();
    await clickChord('C');
    expect(mockPadLoad).not.toHaveBeenCalled();
    expect(calls('padPlay')).toEqual([[[48, 52, 55], 4]]);
    expect(notice()).toBeNull();

    localStorage.removeItem('metrorig_pad_timbre');
    localStorage.removeItem('metrorig_view_mode');
    await openPage();
    await openImprov();
    mockPadLoad.mockClear();
    await pickTimbre('Analog');
    expect(mockPadLoad).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
  });

  it('tim_34 failure notices', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    failFiles([ORCHESTRA_URLS[6], ...SWEEP_URLS]);
    await openPage();
    await openImprov();
    expect(notice()).toBeNull();

    await pickTimbre('Orchestra');
    expect(logged).toHaveBeenCalledWith(`Failed to load ${ORCHESTRA_URLS[6]}:`, expect.any(Error));
    expect(notice()).toBe('Some samples unavailable');

    await pickTimbre('Sweep');
    expect(logged).toHaveBeenCalledWith(`Failed to load ${SWEEP_URLS[0]}:`, expect.any(Error));
    expect(notice()).toBe('Samples unavailable · synth only');

    await pickTimbre('Choir'); // A notice describes the selected timbre
    expect(notice()).toBeNull();
    await pickTimbre('Analog');
    expect(notice()).toBeNull();

    await clickChord('C'); // The synth plays on
    await pickTimbre('Sweep');
    expect(notice()).toBe('Samples unavailable · synth only');
    expect(shownChord()).toBe('C · C E G');
    logged.mockRestore();
  });

  it('tim_34 a failure of another timbre waits until it is selected', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const finish: (() => void)[] = [];
    let fail!: (error: Error) => void;
    mockPadLoad.mockImplementation((_timbre: number, _key: number, url: string) => new Promise<void>((resolve, reject) => {
      finish.push(resolve);
      if (url === SWEEP_URLS[8]) fail = reject;
    }));
    localStorage.setItem('metrorig_pad_timbre', 'Sweep');
    await openPage();
    await openImprov();
    await pickTimbre('Choir');
    for (let index = 0; index < 8; index++) {
      finish[index]();
      await flush();
    }

    fail(new Error('404'));
    await flush();

    expect(logged).toHaveBeenCalledWith(`Failed to load ${SWEEP_URLS[8]}:`, expect.any(Error));
    expect(notice()).toBeNull();

    await pickTimbre('Sweep');
    expect(notice()).toBe('Some samples unavailable');
    logged.mockRestore();
  });

  it('tim_35 retries failed files', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    failFiles(CHOIR_URLS.slice(0, 2));
    await openPage();
    await openImprov();
    expect(notice()).toBe('Some samples unavailable');

    // Opening Improv again asks only for what failed
    mockPadLoad.mockClear();
    failFiles([CHOIR_URLS[0]]);
    await leaveAndReturn();
    expect(loadedUrls()).toEqual(CHOIR_URLS.slice(0, 2));
    expect(notice()).toBe('Some samples unavailable');

    // Picking it again does too
    await pickTimbre('Sweep');
    mockPadLoad.mockClear();
    failFiles([]);
    await pickTimbre('Choir');
    expect(loadedUrls()).toEqual([CHOIR_URLS[0]]);
    expect(mockPadLoad.mock.calls[0][0]).toBe(0);
    expect(notice()).toBeNull();

    mockPadLoad.mockClear();
    await pickTimbre('Sweep');
    await pickTimbre('Choir');
    expect(mockPadLoad).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it('tim_43 load after stop stays silent', async () => {
    await openPage();
    await openImprov();
    await clickChord('Am7');
    const finish: (() => void)[] = [];
    mockPadLoad.mockClear();
    mockPadLoad.mockImplementation(() => new Promise<void>(resolve => finish.push(resolve)));
    await pickTimbre('Orchestra');
    await stopPad();
    audioCalls.length = 0;

    for (let index = 0; index < ORCHESTRA_URLS.length; index++) {
      finish[index]();
      await flush();
    }

    expect(loadedUrls()).toEqual(ORCHESTRA_URLS); // The load finished
    expect(chordCommands()).toEqual([]);
    expect(shownChord()).toBe('No chord playing');
    expect(pressedChords()).toEqual([]);
  });
});

describe('Chord selector', () => {
  beforeEach(() => {
    for (const mock of [mockInit, mockLoadSample, mockLoadTake, mockPadLoad]) {
      mock.mockReset();
      mock.mockResolvedValue(undefined);
    }
  });

  afterEach(() => {
    delete (globalThis as any).indexedDB;
    localStorage.removeItem('metrorig_view_mode');
    localStorage.removeItem('metrorig_pad_timbre');
  });

  const openImprov = async () => {
    await openPage();
    byId<HTMLButtonElement>('nav-improv').click();
    await flush();
  };
  const click = async (button: HTMLButtonElement) => {
    button.click();
    await flush();
  };
  const plays = () => audioCalls.filter(call => call.method === 'padPlay').map(call => call.args);
  const stops = () => audioCalls.filter(call => call.method === 'padStop').length;
  const shown = () => byId('pad-status').textContent;
  const state = (button: HTMLButtonElement) => button.dataset.state;
  const labels = (selector: string) => [...document.querySelectorAll(selector)].map(element => element.textContent);

  it('chd_15 lists the roots', async () => {
    await openImprov();
    expect(labels('#chord-roots button')).toEqual(['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']);
  });

  it('chd_16 groups the types', async () => {
    await openImprov();
    expect(labels('#chord-types h2')).toEqual(['Triads', 'Sevenths', 'Ninths', 'Elevenths', 'Thirteenths', 'Altered']);
    expect(CHORD_FAMILIES).toEqual(labels('#chord-types h2'));
    const families = [...document.querySelectorAll('#chord-types .chord-family')];
    expect(families.map(family => family.querySelectorAll('button').length)).toEqual([6, 9, 7, 5, 2, 5]);
    expect(labels('#chord-types .chord-family:nth-child(4) button')).toEqual(['add11', '11', 'm11', '7(#11)', '7M(#11)']);
    expect(document.querySelectorAll('#chord-types button')).toHaveLength(34);
  });

  it('chd_17 labels the types', async () => {
    await openImprov();
    expect(labels('#chord-types button')).toEqual(CHORD_TYPES.map(({ suffix }) => suffix || 'maj'));
    expect(labels('#chord-types button')[0]).toBe('maj');
  });

  it('chd_18 opens on C major', async () => {
    await openImprov();
    expect(state(rootButton('C'))).toBe('selected');
    expect(state(typeButton('maj'))).toBe('selected');
    expect(document.querySelectorAll('#chord-roots [data-state="selected"], #chord-types [data-state="selected"]')).toHaveLength(2);
    expect(plays()).toEqual([]);
    expect(shown()).toBe('No chord playing');
  });

  it('chd_19 root plays the selected type', async () => {
    await openImprov();
    await click(rootButton('A'));
    expect(plays()).toEqual([[[45, 49, 52], 0]]);
    expect(shown()).toBe('A · A C# E');

    // With another type selected, the next root takes that one
    await click(typeButton('m7'));
    byId<HTMLButtonElement>('pad-stop').click();
    await flush();
    await click(rootButton('D'));
    expect(plays()[plays().length - 1]).toEqual([[50, 53, 57, 60], 0]);
    expect(shown()).toBe('Dm7 · D F A C');
  });

  it('chd_20 type plays on the selected root', async () => {
    await openImprov();
    await click(typeButton('m7'));
    expect(plays()).toEqual([[[48, 51, 55, 58], 0]]);
    expect(shown()).toBe('Cm7 · C Eb G Bb');

    // With another root selected, the next type takes that one
    await click(rootButton('A'));
    byId<HTMLButtonElement>('pad-stop').click();
    await flush();
    await click(typeButton('7'));
    expect(plays()[plays().length - 1]).toEqual([[45, 49, 52, 55], 0]);
    expect(shown()).toBe('A7 · A C# E G');
  });

  it('chd_21 another root keeps the type', async () => {
    await openImprov();
    await click(typeButton('m7'));
    await click(rootButton('D'));
    expect(plays()[1]).toEqual([[50, 53, 57, 60], 0]);
    expect(shown()).toBe('Dm7 · D F A C');
    expect(stops()).toBe(0);
  });

  it('chd_22 another type keeps the root', async () => {
    await openImprov();
    await click(rootButton('D'));
    await click(typeButton('m9'));
    expect(plays()[1]).toEqual([[50, 53, 57, 60, 64], 0]);
    expect(shown()).toBe('Dm9 · D F A C E');
    expect(stops()).toBe(0);
  });

  it('chd_23 the sounding root or type stops it', async () => {
    await openImprov();
    await click(rootButton('D'));
    await click(rootButton('D'));
    expect(stops()).toBe(1);
    expect(shown()).toBe('No chord playing');

    await click(typeButton('m9'));
    await click(typeButton('m9'));
    expect(stops()).toBe(2);
    expect(shown()).toBe('No chord playing');
  });

  it('chd_24 marks the sounding chord', async () => {
    await openImprov();
    await click(typeButton('m7(b5)'));
    await click(rootButton('B'));
    expect(state(rootButton('B'))).toBe('sounding');
    expect(state(typeButton('m7(b5)'))).toBe('sounding');
    expect(rootButton('B').getAttribute('aria-pressed')).toBe('true');
    expect(typeButton('m7(b5)').getAttribute('aria-pressed')).toBe('true');
    expect(pressedChords()).toEqual(['Bm7(b5)']);
    expect(state(rootButton('C'))).toBe('');
    expect(shown()).toBe('Bm7(b5) · B D F A');
    expect(document.querySelectorAll('[data-state="sounding"]')).toHaveLength(2);
  });

  it('chd_25 marks the selection', async () => {
    await openImprov();
    await click(rootButton('G'));
    byId<HTMLButtonElement>('pad-stop').click();
    await flush();
    expect(state(rootButton('G'))).toBe('selected');
    expect(rootButton('G').getAttribute('aria-pressed')).toBe('false');
    expect(state(typeButton('maj'))).toBe('selected');
    expect(typeButton('maj').getAttribute('aria-pressed')).toBe('false');
  });

  it('chd_26 keeps the selection after a stop', async () => {
    await openImprov();
    await click(typeButton('13'));
    await click(rootButton('Eb'));
    await click(typeButton('13'));
    expect(shown()).toBe('No chord playing');
    expect(state(rootButton('Eb'))).toBe('selected');
    expect(state(typeButton('13'))).toBe('selected');

    await click(rootButton('Eb'));
    expect(shown()).toBe('Eb13 · Eb G Db F C');
  });

  it('chd_27 uses real buttons', async () => {
    await openImprov();
    const buttons = document.querySelectorAll<HTMLButtonElement>('#chord-roots button, #chord-types button');
    expect(buttons).toHaveLength(46);
    buttons.forEach(button => {
      expect(button.tagName).toBe('BUTTON');
      expect(button.type).toBe('button');
      expect(button.tabIndex).toBe(0);
      expect(button.disabled).toBe(false);
    });
  });

  it('chd_33 settles on the last chord', async () => {
    await openImprov();
    rootButton('D').click();
    rootButton('E').click();
    typeButton('m7').click();
    await flush();
    expect(shown()).toBe('Em7 · E G B D');
    expect(plays()).toEqual([[[52, 55, 59, 62], 0]]);
  });

  it('chd_34 a timbre pick replays a new chord', async () => {
    await openImprov();
    await click(typeButton('11'));
    await click(rootButton('A'));
    const select = byId<HTMLSelectElement>('pad-timbre');
    select.value = 'Orchestra';
    select.dispatchEvent(new Event('change'));
    await flush();
    expect(plays()[plays().length - 1]).toEqual([[21, 33, 45, 52, 55, 59, 62], 2]);
    expect(stops()).toBe(0);
  });

  it('chd_35 resumes audio within the click', async () => {
    await openImprov();
    (mockNode.resumeContext as any).mockClear();
    typeButton('m7').click(); // No await: the browser only honours it within the click
    expect(mockNode.resumeContext).toHaveBeenCalledTimes(1);
    rootButton('D').click();
    expect(mockNode.resumeContext).toHaveBeenCalledTimes(2);
    await flush();
  });

  it('chd_36 click during a fade', async () => {
    await openImprov();
    await click(rootButton('D'));
    byId<HTMLButtonElement>('pad-stop').click(); // The pad is fading out
    await flush();
    await click(typeButton('m'));
    expect(plays()[plays().length - 1]).toEqual([[50, 53, 57], 0]);
    expect(shown()).toBe('Dm · D F A');
  });
});

describe('Stadium tempo', () => {
  const up = () => byId<HTMLButtonElement>('btn-stadium-bpm-up');
  const down = () => byId<HTMLButtonElement>('btn-stadium-bpm-down');
  const shownBpm = () => byId('stadium-bpm').innerText;
  const key = (key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };

  async function openStadium() {
    await openPage();
    byId<HTMLButtonElement>('nav-stadium').click();
    await flush();
  }

  // Sets the tempo through the header slider, as the user would
  function slideTo(bpm: number) {
    const slider = byId<HTMLInputElement>('bpm-slider');
    slider.value = String(bpm);
    slider.dispatchEvent(new Event('input'));
  }

  afterEach(() => localStorage.removeItem('metrorig_view_mode'));

  it('TMP-01 the + button raises the Stadium tempo 1 BPM', async () => {
    await openStadium();
    expect(shownBpm()).toBe('120.0');
    up().click();
    expect(shownBpm()).toBe('121.0');
  });

  it('TMP-02 the − button lowers the Stadium tempo 1 BPM', async () => {
    await openStadium();
    expect(down().textContent).toBe('−');
    down().click();
    expect(shownBpm()).toBe('119.0');
  });

  it('TMP-03 the raising keys on the Stadium raise the tempo 1 BPM each', async () => {
    await openStadium();
    key('+');
    expect(shownBpm()).toBe('121.0');
    key('=');
    expect(shownBpm()).toBe('122.0');
    // The numpad's `+` sends the same `key`, which is all the page reads; this pins that it is not filtered by `code`
    key('+', { code: 'NumpadAdd' });
    expect(shownBpm()).toBe('123.0');
  });

  it('TMP-04 the lowering keys on the Stadium lower the tempo 1 BPM each', async () => {
    await openStadium();
    key('-');
    expect(shownBpm()).toBe('119.0');
    key('-', { code: 'NumpadSubtract' });
    expect(shownBpm()).toBe('118.0');
  });

  it("TMP-05 a key with Ctrl or Cmd leaves the tempo and the browser's action", async () => {
    await openStadium();
    ['+', '=', '-'].forEach(k => {
      expect(key(k, { ctrlKey: true }).defaultPrevented).toBe(false);
      expect(key(k, { metaKey: true }).defaultPrevented).toBe(false);
    });
    expect(shownBpm()).toBe('120.0');
    expect(byId('bpm-slider').value).toBe('120');
  });

  it('TMP-07 a key typed in a text field leaves the tempo', async () => {
    await openStadium();
    const field = byId<HTMLInputElement>('preset-name');
    ['+', '=', '-'].forEach(k => expect(key(k, {}, field).defaultPrevented).toBe(false));
    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    byId('stadium-view').appendChild(editable);
    ['+', '=', '-'].forEach(k => expect(key(k, {}, editable).defaultPrevented).toBe(false));
    expect(shownBpm()).toBe('120.0');

    // Focus left on the header slider or the Trainer checkbox is not a text field
    expect(key('+', {}, byId('bpm-slider')).defaultPrevented).toBe(true);
    expect(key('+', {}, byId('trainer-enable')).defaultPrevented).toBe(true);
    expect(shownBpm()).toBe('122.0');
  });

  it('TMP-08 at 240 BPM the + button is disabled and + leaves the tempo', async () => {
    await openStadium();
    slideTo(239);
    expect(up().disabled).toBe(false);
    up().click();
    expect(shownBpm()).toBe('240.0');
    expect(up().disabled).toBe(true);
    expect(down().disabled).toBe(false);
    expect(key('+').defaultPrevented).toBe(false); // Ignored: the browser keeps the key
    expect(shownBpm()).toBe('240.0');
  });

  it('TMP-09 at 40 BPM the − button is disabled and - leaves the tempo', async () => {
    await openStadium();
    slideTo(41);
    down().click();
    expect(shownBpm()).toBe('40.0');
    expect(down().disabled).toBe(true);
    expect(up().disabled).toBe(false);
    expect(key('-').defaultPrevented).toBe(false);
    expect(shownBpm()).toBe('40.0');
  });

  it('TMP-10 an enabled Trainer disables both buttons and the keys', async () => {
    await openStadium();
    const routine = byId<HTMLSelectElement>('stadium-preset-selector');
    routine.value = 'factory:trainer_calvagada_148_190';
    routine.dispatchEvent(new Event('change'));
    await flush();
    expect(up().disabled).toBe(true);
    expect(down().disabled).toBe(true);
    const before = shownBpm();
    up().click();
    expect(key('+').defaultPrevented).toBe(false);
    expect(key('-').defaultPrevented).toBe(false);
    expect(shownBpm()).toBe(before);

    // Turned off in the Editor, the steps come back
    byId('trainer-enable').checked = false;
    byId('trainer-enable').dispatchEvent(new Event('change'));
    expect(up().disabled).toBe(false);
    expect(down().disabled).toBe(false);
    up().click();
    expect(shownBpm()).toBe((Number(before) + 1).toFixed(1));
  });

  it('TMP-13 a Stadium step moves the header number and slider', async () => {
    await openStadium();
    up().click();
    expect(byId('bpm-number').innerText).toBe('121');
    expect(byId('bpm-slider-value').innerText).toBe('121');
    expect(byId('bpm-slider').value).toBe('121');
    key('-');
    key('-');
    expect(byId('bpm-number').innerText).toBe('119');
    expect(byId('bpm-slider').value).toBe('119');
  });
});

describe('Mobile App', () => {
  const SCREENS = ['editor', 'stadium', 'grooves', 'improv'] as const;
  const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('.view-link')];
  const shownScreens = () => SCREENS.map(name => `${name}-view`).filter(id => !byId(id).classList.contains('hidden'));
  const marked = () => tabs().filter(tab => tab.hasAttribute('aria-current')).map(tab => [tab.id, tab.getAttribute('aria-current')]);
  const improvDotLit = () => byId('nav-improv').querySelector('#improv-dot')!.classList.contains('lit');

  afterEach(() => localStorage.removeItem('metrorig_view_mode'));

  it('mob_41 first visit opens on stadium', async () => {
    localStorage.removeItem('metrorig_view_mode');
    await openPage();
    expect(shownScreens()).toEqual(['stadium-view']);
    expect(marked()).toEqual([['nav-stadium', 'page']]);
  });

  it('mob_42 a saved screen still opens first', async () => {
    for (const name of ['editor', 'grooves', 'improv'] as const) {
      localStorage.setItem('metrorig_view_mode', name);
      await openPage();
      expect(shownScreens()).toEqual([`${name}-view`]);
      expect(marked()).toEqual([[`nav-${name}`, 'page']]);
    }
  });

  it('mob_07 tab shows its screen and marks only itself', async () => {
    await openPage();
    expect(tabs().map(tab => tab.id)).toEqual(['nav-stadium', 'nav-editor', 'nav-grooves', 'nav-improv']);
    // Every order a thumb might take, ending back on the Editor
    for (const name of ['stadium', 'grooves', 'improv', 'editor', 'improv', 'stadium', 'editor'] as const) {
      byId<HTMLButtonElement>(`nav-${name}`).click();
      await flush();
      expect(shownScreens()).toEqual([`${name}-view`]);
      expect(marked()).toEqual([[`nav-${name}`, 'page']]);
    }
  });

  it('mob_08 improv tab dot follows the pad', async () => {
    await openPage();
    byId<HTMLButtonElement>('nav-improv').click();
    await flush();
    expect(improvDotLit()).toBe(false);

    pressChord('Am');
    await flush();
    expect(improvDotLit()).toBe(true);

    // The dot is on the tab, so it stays lit while another screen is shown
    byId<HTMLButtonElement>('nav-editor').click();
    await flush();
    expect(improvDotLit()).toBe(true);

    byId<HTMLButtonElement>('nav-improv').click();
    byId<HTMLButtonElement>('pad-stop').click();
    await flush();
    expect(improvDotLit()).toBe(false);
  });
  const transportPlay = () => byId<HTMLButtonElement>('transport-play');
  const transportUp = () => byId<HTMLButtonElement>('transport-bpm-up');
  const transportDown = () => byId<HTMLButtonElement>('transport-bpm-down');
  const transportBpm = () => byId('transport-bpm').innerText;
  const playing = () => [transportPlay().classList.contains('playing'), byId('btn-play').classList.contains('playing')];
  // The tempo as the transport bar, the Tempo Bus number, its slider and the slider's readout show it
  const shownTempo = () => [transportBpm(), byId('bpm-number').innerText, byId('bpm-slider').value, byId('bpm-slider-value').innerText];
  const slideTo = (bpm: number) => {
    byId('bpm-slider').value = String(bpm);
    byId('bpm-slider').dispatchEvent(new Event('input'));
  };
  const setTrainer = (enabled: boolean) => {
    byId('trainer-enable').checked = enabled;
    byId('trainer-enable').dispatchEvent(new Event('change'));
  };

  it('mob_15 transport play starts and both show stop', async () => {
    await openPage();
    expect(byId('transport-bar').closest('#editor-view')).not.toBeNull();
    expect(playing()).toEqual([false, false]);
    transportPlay().click();
    await flush();
    expect(calls('start')).toHaveLength(1);
    expect(calls('stop')).toHaveLength(0);
    expect(playing()).toEqual([true, true]);
    expect(transportPlay().querySelector('.icon-stop')!.textContent).toBe('■ STOP');
  });

  it('mob_16 transport stop stops and both show play', async () => {
    await openPage();
    transportPlay().click();
    await flush();
    transportPlay().click();
    await flush();
    expect(calls('start')).toHaveLength(1);
    expect(calls('stop')).toHaveLength(1);
    expect(playing()).toEqual([false, false]);
    expect(transportPlay().querySelector('.icon-play')!.textContent).toBe('▶ PLAY');
  });

  it('mob_17 tempo bus play mirrors to the transport bar', async () => {
    await openPage();
    await clickPlay();
    expect(calls('start')).toHaveLength(1);
    expect(playing()).toEqual([true, true]);
    await clickPlay();
    expect(calls('stop')).toHaveLength(1);
    expect(playing()).toEqual([false, false]);
  });

  it('mob_18 plus raises one bpm everywhere', async () => {
    await openPage();
    expect(shownTempo()).toEqual(['120', '120', '120', '120']);
    transportUp().click();
    expect(shownTempo()).toEqual(['121', '121', '121', '121']);
    expect(byId('stadium-bpm').innerText).toBe('121.0');
    // The independent test: two taps while playing
    transportPlay().click();
    await flush();
    transportUp().click();
    expect(shownTempo()).toEqual(['122', '122', '122', '122']);
    expect(lastCall('setBpm')).toEqual([122]);
  });

  it('mob_19 minus lowers one bpm everywhere', async () => {
    await openPage();
    transportDown().click();
    expect(shownTempo()).toEqual(['119', '119', '119', '119']);
    expect(byId('stadium-bpm').innerText).toBe('119.0');
    transportDown().click();
    expect(shownTempo()).toEqual(['118', '118', '118', '118']);
  });

  it('mob_20 transport tempo follows slider preset and trainer', async () => {
    await openPage();
    slideTo(150);
    expect(transportBpm()).toBe('150');

    await selectPreset('factory:metal');
    expect(transportBpm()).toBe('140');

    // A Stadium step reaches it too
    byId<HTMLButtonElement>('btn-stadium-bpm-up').click();
    expect(transportBpm()).toBe('141');

    // While playing it shows the live tempo a Trainer steps through, and the preset's again on Stop
    setTrainer(true);
    transportPlay().click();
    await flush();
    tick({ currentBpm: 130 });
    expect(transportBpm()).toBe('130');
    tick({ currentBpm: 127.34 });
    expect(transportBpm()).toBe('127.3');
    expect(transportBpm()).toBe(byId('bpm-number').innerText);
    transportPlay().click();
    await flush();
    expect(transportBpm()).toBe(byId('bpm-number').innerText);
    expect(transportBpm()).toBe(byId('bpm-slider').value);
  });

  it('mob_21 tempo bounds disable the steps', async () => {
    await openPage();
    expect([transportDown().disabled, transportUp().disabled]).toEqual([false, false]);
    slideTo(239);
    transportUp().click();
    expect(shownTempo()).toEqual(['240', '240', '240', '240']);
    expect([transportDown().disabled, transportUp().disabled]).toEqual([false, true]);
    transportUp().click();
    expect(shownTempo()).toEqual(['240', '240', '240', '240']);

    slideTo(41);
    transportDown().click();
    expect(shownTempo()).toEqual(['40', '40', '40', '40']);
    expect([transportDown().disabled, transportUp().disabled]).toEqual([true, false]);
    transportDown().click();
    expect(shownTempo()).toEqual(['40', '40', '40', '40']);
  });

  it('mob_22 trainer disables the steps', async () => {
    await openPage();
    setTrainer(true);
    expect([transportDown().disabled, transportUp().disabled]).toEqual([true, true]);
    transportUp().click();
    transportDown().click();
    expect(shownTempo()).toEqual(['120', '120', '120', '120']);

    setTrainer(false);
    expect([transportDown().disabled, transportUp().disabled]).toEqual([false, false]);
    transportUp().click();
    expect(shownTempo()).toEqual(['121', '121', '121', '121']);

    // A Trainer routine loaded as a preset disables them as well
    await selectPreset('factory:trainer_calvagada_148_190');
    expect([transportDown().disabled, transportUp().disabled]).toEqual([true, true]);
  });
});

describe('Editor', () => {
  afterEach(() => {
    delete (globalThis as any).indexedDB;
  });

  const cells = (trackId: number) => [...document.querySelectorAll<HTMLElement>(`.step-cell[data-track="${trackId}"]`)];
  const figure = (name: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('.figure-btn')].find(button => button.firstChild?.textContent === name)!;
  const stamp = (name: string, trackId: number, cell: number) => {
    figure(name).click();
    cells(trackId)[cell].click();
  };
  const TUPLET_FIGURES = ['Triplet', 'Triplet Rest', 'Sextuplet', 'Sextuplet Rest'];

  it('tup_10 tuplet figures are disabled outside /4', async () => {
    await openPage();
    expect(TUPLET_FIGURES.map(name => figure(name).disabled)).toEqual([false, false, false, false]);

    byId<HTMLButtonElement>('time-sig-den-up').click(); // 4/8
    expect(byId('time-sig-den').value).toBe('8');
    expect(TUPLET_FIGURES.map(name => figure(name).disabled)).toEqual([true, true, true, true]);
    expect(figure('16ths').disabled).toBe(false);

    byId<HTMLButtonElement>('time-sig-den-down').click(); // 4/4
    expect(TUPLET_FIGURES.map(name => figure(name).disabled)).toEqual([false, false, false, false]);
  });

  it("tup_20 tuplet cells share a straight beat's width", async () => {
    await openPage();
    stamp('Triplet', 1, 4); // Beat 2
    stamp('Sextuplet', 1, 7); // Beat 3, after the triplet's 3 cells

    // 12 sub-columns per beat, a spacer between beats: beat 1 is columns 2-13, beat 2 15-26, beat 3 28-39
    const columns = byId('grid-container').style.gridTemplateColumns.split(' ');
    expect(columns.filter(column => column === '1fr')).toHaveLength(48);
    expect(columns.filter(column => column === '0.5rem')).toHaveLength(3);

    for (const trackId of [0, 1, 2]) {
      const spans = cells(trackId).map(cell => cell.style.gridColumn);
      expect(spans).toHaveLength(4 + 3 + 6 + 4);
      expect(spans.slice(0, 4)).toEqual(['2 / span 3', '5 / span 3', '8 / span 3', '11 / span 3']);
      expect(spans.slice(4, 7)).toEqual(['15 / span 4', '19 / span 4', '23 / span 4']);
      expect(spans.slice(7, 13)).toEqual(['28 / span 2', '30 / span 2', '32 / span 2', '34 / span 2', '36 / span 2', '38 / span 2']);
    }
    expect(cells(1).slice(4, 13).map(cell => cell.innerText)).toEqual(new Array(9).fill('●'));
  });

  it('tup_21 tuplet beats carry 3 or 6', async () => {
    await openPage();
    expect(document.querySelectorAll('.tuplet-label')).toHaveLength(0);

    stamp('Triplet', 1, 4);
    stamp('Sextuplet Rest', 1, 7);
    const labels = [...document.querySelectorAll<HTMLElement>('.tuplet-label')];
    expect(labels.map(label => [label.innerText, label.style.gridRow, label.style.gridColumn]))
      .toEqual([['3', '1', '15 / span 12'], ['6', '1', '28 / span 12']]);
    // Each beat keeps its number on its first cell
    expect([...document.querySelectorAll<HTMLElement>('.step-count.beat-start')].map(count => count.innerText))
      .toEqual(['1', '2', '3', '4']);

    stamp('Quarter', 1, 4); // Beat 2 back to straight
    expect([...document.querySelectorAll<HTMLElement>('.tuplet-label')].map(label => label.innerText)).toEqual(['6']);
  });

  it('tup_22 the grid marks sustain inside a triplet beat', async () => {
    await openPage();
    stamp('Triplet Rest', 2, 4);
    figure('Step').click();
    cells(2)[4].click();
    cells(2)[6].click();

    expect(cells(2).slice(4, 7).map(cell => cell.classList.contains('sustain'))).toEqual([false, true, false]);
  });
});

describe('Stadium', () => {
  afterEach(() => {
    delete (globalThis as any).indexedDB;
    mockGsap.fromTo.mockClear();
  });

  // Writes a triplet on beat 2 of the bar with the Editor's own controls
  const writeTriplet = () => {
    [...document.querySelectorAll<HTMLButtonElement>('.figure-btn')].find(button => button.firstChild?.textContent === 'Triplet')!.click();
    document.querySelectorAll<HTMLElement>('.step-cell[data-track="1"]')[4].click();
  };
  // Where a point of the ring sits, as a fraction of the bar clockwise from 12 o'clock
  const fractionAt = (x: number, y: number) => ((Math.atan2(y, x) + Math.PI / 2) / (2 * Math.PI) + 1) % 1;
  const sliceEnds = (slice: Element) => {
    const numbers = slice.getAttribute('d')!.match(/-?[\d.]+(e-?\d+)?/g)!.map(Number);
    // M x1 y1 A r r 0 large 1 x2 y2 ...
    return [fractionAt(numbers[0], numbers[1]), fractionAt(numbers[9], numbers[10])];
  };

  it('tup_23 tuplet slices sit at their time', async () => {
    await openPage();
    writeTriplet();

    for (const ring of ['0', '1', '2', '3']) {
      const slices = [...document.querySelectorAll(`.clock-slice[data-track="${ring}"]`)];
      expect(slices).toHaveLength(4 + 3 + 4 + 4);
      const triplet = slices.slice(4, 7).map(sliceEnds);
      // 3 equal slices sharing the quarter of the ring from 1/4 to 1/2
      [[1 / 4, 1 / 3], [1 / 3, 5 / 12], [5 / 12, 1 / 2]].forEach(([start, end], k) => {
        expect(triplet[k][0]).toBeCloseTo(start, 3);
        expect(triplet[k][1]).toBeCloseTo(end, 3);
      });
      expect(sliceEnds(slices[3])[1]).toBeCloseTo(1 / 4, 3);
      expect(sliceEnds(slices[7])[0]).toBeCloseTo(1 / 2, 3);
    }
    // The Snare's triplet hits light their slices
    const snareRing = STADIUM_GROUPS.findIndex(group => group.trackIds.includes(1));
    const ring = [...document.querySelectorAll(`.clock-slice[data-track="${snareRing}"]`)];
    expect(ring.slice(4, 7).map(slice => slice.classList.contains('on'))).toEqual([true, true, true]);
  });

  it('tup_24 the lit beat follows a tuplet cell', async () => {
    await openPage();
    writeTriplet();
    await clickPlay();
    mockGsap.fromTo.mockClear();

    tick({ currentBpm: 120, beatIndex: 6 }); // The triplet's last cell
    expect(document.querySelector('.clock-label.active')?.textContent).toBe('2');
    const hand = mockGsap.fromTo.mock.calls.find(call => call[0] === byId('clock-hand'))!;
    expect(hand[1].rotation).toBeCloseTo(150, 6);
    expect(hand[2].rotation).toBeCloseTo(180, 6);
    expect(hand[2].duration).toBeCloseTo(0.5 / 3, 6); // A third of a beat at 120 BPM

    tick({ currentBpm: 120, beatIndex: 7 }); // Beat 3, straight again
    expect(document.querySelector('.clock-label.active')?.textContent).toBe('3');
  });
});

describe('Deep Architecture', () => {
  afterEach(() => {
    delete (globalThis as any).indexedDB;
    mockGsap.fromTo.mockClear();
  });

  it('deep_03 Editor renders without mutating gridData', async () => {
    const { mount: mountEditor } = await import('../src/ui/editor');
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8')
      .replace(/<link[^>]*stylesheet[^>]*>/g, '');
    document.documentElement.innerHTML = html;

    // Frozen sparse gridData missing tracks 2..12: any `gridData[id] ??=` mutation throws under strict mode
    const frozenGrid = Object.freeze({
      0: Object.freeze([2, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
      1: Object.freeze([1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]),
    });
    const frozenPreset = Object.freeze({
      id: 'frozen_tuplet',
      name: 'Frozen Tuplet',
      bpm: 120,
      timeSignature: '4/4',
      measureLength: 16,
      bars: 1,
      beatCells: Object.freeze([Object.freeze([4, 3, 4, 4])]),
      gridData: frozenGrid,
      trainerSettings: {
        enabled: false, startBpm: 100, targetBpm: 150, increment: 5,
        stepType: 'measures' as const, stepValue: 4, curve: 'stepped' as const,
      },
    });
    const listeners = new Set<(change: string) => void>();
    const fakeSession = {
      preset: frozenPreset,
      view: 'editor',
      viewBar: 0,
      playBar: 0,
      isPlaying: false,
      figure: null,
      mix: { muted: new Set<number>(), soloed: new Set<number>() },
      position: { bar: 1, step: -1 },
      lastTick: null,
      catalog: {
        signaturePresets: [],
        genrePresets: [],
        songs: [],
        trainerPresets: [],
        factoryGrooves: [],
        userPresets: () => Promise.resolve([]),
        userGrooves: () => Promise.resolve([]),
      },
      trainerFields: { enabled: false, startBpm: '100', targetBpm: '150', increment: '5', stepType: 'measures', stepValue: '4' },
      subscribe: (fn: (change: string) => void) => { listeners.add(fn); return () => listeners.delete(fn); },
      editStep: vi.fn(),
      selectFigure: vi.fn(),
      showBar: vi.fn(),
      toggleMute: vi.fn(),
      toggleSolo: vi.fn(),
      setTimeSignature: vi.fn(() => 'unchanged'),
      applyGroove: vi.fn(),
      saveGroove: vi.fn(() => Promise.resolve()),
      setTrainer: vi.fn(),
      setTypedTrainer: vi.fn(),
    } as any;

    expect(() => mountEditor(fakeSession)).not.toThrow();
    listeners.forEach(fn => fn('grid'));
    expect(Object.keys(frozenGrid)).toEqual(['0', '1']);
    expect(document.querySelectorAll('.track-label')).toHaveLength(13);
    expect(document.querySelectorAll('.step-cell')).toHaveLength(13 * 15);
    expect(document.querySelector('.tuplet-label')?.textContent).toBe('3');

    // Clicking a rendered step cell delegates to session.editStep without mutating frozenGrid
    const targetCell = document.querySelectorAll<HTMLElement>('.step-cell[data-track="2"]')[4];
    targetCell.click();
    expect(fakeSession.editStep).toHaveBeenCalledWith(2, 4);
    expect(Object.keys(frozenGrid)).toEqual(['0', '1']);

    // Source check: Editor never fabricates synthetic `{ beatCells: undefined }` objects or mutates gridData
    const editorSource = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/editor.ts'), 'utf8');
    expect(editorSource).not.toMatch(/beatCells:\s*undefined/);
    expect(editorSource).not.toMatch(/gridData\[[^\]]+\]\s*(\?\?=|=)/);
  });

  it('bootApp composes injected dependencies and mounts all five screens', async () => {
    document.documentElement.innerHTML = '';
    vi.resetModules();
    const { bootApp } = await import('../src/main');

    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8')
      .replace(/<link[^>]*stylesheet[^>]*>/g, '');
    document.documentElement.innerHTML = html;

    const savedPresets: any[] = [];
    const session = bootApp({
      database: {
        savePreset: async p => { savedPresets.push(p); },
        getAllPresets: async () => savedPresets,
        saveGroove: async () => {},
        getAllGrooves: async () => [],
      },
      wakeLock: null,
    });

    expect(session.view).toBe('stadium');
    expect(document.querySelectorAll('.track-label')).toHaveLength(13);
    expect(document.querySelectorAll('.chord-btn').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.clock-slice').length).toBeGreaterThan(0);

    await session.savePreset('Booted Preset');
    expect(savedPresets).toHaveLength(1);
    expect(savedPresets[0].name).toBe('Booted Preset');
  });

  it('deep_18 Stadium keeps raw trainer text and Editor drives trainerDot from Session', async () => {
    await openPage();

    // Typing invalid/incomplete Speed Trainer fields preserves raw text in Stadium (L-045)
    const enable = byId<HTMLInputElement>('trainer-enable');
    const start = byId<HTMLInputElement>('trainer-start');
    const target = byId<HTMLInputElement>('trainer-target');
    const inc = byId<HTMLInputElement>('trainer-inc');
    const val = byId<HTMLInputElement>('trainer-val');

    enable.checked = true;
    enable.dispatchEvent(new Event('change'));
    expect(byId('trainer-dot').classList.contains('visible')).toBe(true);

    start.value = '080';
    start.dispatchEvent(new Event('input'));
    target.value = '160';
    target.dispatchEvent(new Event('input'));
    inc.value = '';
    inc.dispatchEvent(new Event('input'));
    val.value = '1.0';
    val.dispatchEvent(new Event('input'));

    byId<HTMLButtonElement>('nav-stadium').click();
    await flush();
    expect(byId('stadium-status').innerText).toBe('Trainer 080 → 160 BPM · + every 1.0 bars');
    expect(byId('stadium-status-dot').classList.contains('lit')).toBe(true);

    // Mount Editor against a controlled Session to prove trainerDot reacts ONLY to Session events,
    // not to a standalone checkbox listener
    document.documentElement.innerHTML = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8')
      .replace(/<link[^>]*stylesheet[^>]*>/g, '');
    const { mount: mountEditor } = await import('../src/ui/editor');
    const listeners = new Set<(change: string) => void>();
    const trainerSettings = {
      enabled: false, startBpm: 100, targetBpm: 150, increment: 5,
      stepType: 'measures' as const, stepValue: 4, curve: 'stepped' as const,
    };
    const fakeSession = {
      preset: {
        id: 'default', name: 'Test', bpm: 120, timeSignature: '4/4', measureLength: 16, bars: 1,
        gridData: { 0: [2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] },
        trainerSettings,
      },
      view: 'editor', viewBar: 0, playBar: 0, isPlaying: false, figure: null,
      mix: { muted: new Set<number>(), soloed: new Set<number>() },
      position: { bar: 1, step: -1 }, lastTick: null,
      catalog: { factoryGrooves: [], userGrooves: () => Promise.resolve([]) },
      trainerFields: { enabled: false, startBpm: '100', targetBpm: '150', increment: '5', stepType: 'measures', stepValue: '4' },
      subscribe: (fn: (change: string) => void) => { listeners.add(fn); return () => listeners.delete(fn); },
      editStep: vi.fn(), selectFigure: vi.fn(), showBar: vi.fn(),
      toggleMute: vi.fn(), toggleSolo: vi.fn(), setTimeSignature: vi.fn(() => 'unchanged'),
      applyGroove: vi.fn(), saveGroove: vi.fn(() => Promise.resolve()),
      setTrainer: vi.fn(), setTrainerFields: vi.fn(),
    } as any;

    mountEditor(fakeSession);
    const dot = byId('trainer-dot');
    const cb = byId<HTMLInputElement>('trainer-enable');
    expect(dot.classList.contains('visible')).toBe(false);

    // Changing the checkbox without Session emitting 'trainer' leaves trainerDot unchanged
    cb.checked = true;
    cb.dispatchEvent(new Event('change'));
    expect(dot.classList.contains('visible')).toBe(false);

    // Session state + 'trainer' event drives trainerDot on and off
    trainerSettings.enabled = true;
    listeners.forEach(fn => fn('trainer'));
    expect(dot.classList.contains('visible')).toBe(true);
    trainerSettings.enabled = false;
    listeners.forEach(fn => fn('trainer'));
    expect(dot.classList.contains('visible')).toBe(false);
  });

  it('deep_19 Editor preserves step-cell DOM nodes on mix and playback updates', async () => {
    await openPage();
    byId<HTMLButtonElement>('nav-editor').click();
    await flush();

    const cellsBefore = [...document.querySelectorAll('#grid-container .step-cell')];
    const labelsBefore = [...document.querySelectorAll('#grid-container .track-label')];
    expect(cellsBefore.length).toBe(13 * 16);

    // Mute track 1: DOM nodes stay identical while aria-pressed and .silenced update in place
    const mute1 = byId<HTMLButtonElement>('mute-1');
    mute1.click();
    expect(mute1.getAttribute('aria-pressed')).toBe('true');
    const cellsAfterMute = [...document.querySelectorAll('#grid-container .step-cell')];
    const labelsAfterMute = [...document.querySelectorAll('#grid-container .track-label')];
    expect(cellsAfterMute).toHaveLength(cellsBefore.length);
    cellsBefore.forEach((node, i) => expect(cellsAfterMute[i]).toBe(node));
    labelsBefore.forEach((node, i) => expect(labelsAfterMute[i]).toBe(node));
    expect(document.querySelector('#grid-container .track-label[data-track="1"]')!.classList.contains('silenced')).toBe(true);
    expect(document.querySelector('#grid-container .step-cell[data-track="1"]')!.classList.contains('silenced')).toBe(true);
    expect(document.querySelector('#grid-container .step-cell[data-track="2"]')!.classList.contains('silenced')).toBe(false);

    // Solo track 2: DOM nodes stay identical while non-soloed tracks dim
    const solo2 = byId<HTMLButtonElement>('solo-2');
    solo2.click();
    expect(solo2.getAttribute('aria-pressed')).toBe('true');
    const cellsAfterSolo = [...document.querySelectorAll('#grid-container .step-cell')];
    cellsBefore.forEach((node, i) => expect(cellsAfterSolo[i]).toBe(node));
    expect(document.querySelector('#grid-container .step-cell[data-track="2"]')!.classList.contains('silenced')).toBe(false);
    expect(document.querySelector('#grid-container .step-cell[data-track="0"]')!.classList.contains('silenced')).toBe(true);

    // Play and Stop on bar 1: DOM nodes stay identical while sequencerDot and position update
    await clickPlay();
    expect(byId('sequencer-dot').classList.contains('lit')).toBe(true);
    const cellsAfterPlay = [...document.querySelectorAll('#grid-container .step-cell')];
    cellsBefore.forEach((node, i) => expect(cellsAfterPlay[i]).toBe(node));

    tick({ beatIndex: 4, currentBpm: 120, activeTrackIds: [0] });
    expect(byId('pattern-pos-value').textContent).toBe('BAR 01 · STEP 05');

    await clickPlay();
    expect(byId('sequencer-dot').classList.contains('lit')).toBe(false);
    expect(byId('pattern-pos-value').textContent).toBe('BAR 01 · STEP 01');
    const cellsAfterStop = [...document.querySelectorAll('#grid-container .step-cell')];
    cellsBefore.forEach((node, i) => expect(cellsAfterStop[i]).toBe(node));
  });

  it('deep_17 Header, Stadium, and Editor consume Session displayBpm and catalog without prefixes', async () => {
    await openPage();

    // Header and Stadium stay synchronized with Session.displayBpm across preset load, Play, tick, and Stop
    const presetSelector = byId<HTMLSelectElement>('preset-selector');
    presetSelector.value = 'factory:trainer_calvagada_148_190';
    presetSelector.dispatchEvent(new Event('change'));
    expect(byId('bpm-number').innerText).toBe('148');
    expect(byId('stadium-bpm').innerText).toBe('148.0');

    await clickPlay();
    expect(byId('bpm-number').innerText).toBe('148');
    expect(byId('stadium-bpm').innerText).toBe('148.0');

    tick({ beatIndex: 0, currentBpm: 162.5, activeTrackIds: [0] });
    expect(byId('bpm-number').innerText).toBe('162.5');
    expect(byId('stadium-bpm').innerText).toBe('162.5');

    await clickPlay(); // Stop clears cached tick and restores preset BPM in both screens
    expect(byId('bpm-number').innerText).toBe('148');
    expect(byId('stadium-bpm').innerText).toBe('148.0');

    // Source check: UI screens never import startBpmFor or SONGS or build factory:/song:/user: prefixes
    for (const uiFile of ['src/ui/header.ts', 'src/ui/stadium.ts', 'src/ui/editor.ts']) {
      const source = fs.readFileSync(path.resolve(process.cwd(), uiFile), 'utf8');
      expect(source, `${uiFile} should not import startBpmFor`).not.toContain('startBpmFor');
      expect(source, `${uiFile} should not import SONGS`).not.toContain('SONGS');
      expect(source, `${uiFile} should not construct factory:/song:/user: prefixes`).not.toMatch(/['"`](factory|song|user):/);
    }
  });
});
