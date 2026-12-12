import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const TRACK_COUNT = 13;

const EXPECTED_WASM_EXPORTS = [
  '__data_end',
  '__heap_base',
  'engine_alloc',
  'engine_commit_pattern',
  'engine_free',
  'engine_free_buf',
  'engine_get_tick',
  'engine_load_sample',
  'engine_load_take',
  'engine_new',
  'engine_pad_load',
  'engine_pad_load_begin',
  'engine_pad_load_end',
  'engine_pad_play',
  'engine_pad_set_volume',
  'engine_pad_stop',
  'engine_process',
  'engine_replace_trainer',
  'engine_restart_pattern',
  'engine_set_bpm',
  'engine_set_click_mode',
  'engine_set_trainer',
  'engine_start',
  'engine_stop',
  'engine_update_grid',
  'memory',
];

function commitPattern(
  engine: any,
  ptr: number,
  measureLength: number,
  bars: number,
  units: number[],
  tracks: Record<number, number[]>,
): number {
  const cells = units.length;
  const data = new Uint8Array(cells * (TRACK_COUNT + 1));
  data.set(units, 0);
  for (const [track, steps] of Object.entries(tracks)) {
    data.set(steps.slice(0, cells), (Number(track) + 1) * cells);
  }
  const dataPtr = engine.engine_alloc(data.length);
  new Uint8Array(engine.memory.buffer, dataPtr, data.length).set(data);
  const ok = engine.engine_commit_pattern(ptr, measureLength, bars, cells, dataPtr, data.length);
  engine.engine_free_buf(dataPtr, data.length);
  return ok;
}

describe('Shipped WASM', () => {
  it('deep_06 exports atomic commit and omits split meter setters', () => {
    const wasm = fs.readFileSync(path.resolve(__dirname, '../public/pkg/metrorig_audio_bg.wasm'));
    const exports = WebAssembly.Module.exports(new WebAssembly.Module(wasm)).map(entry => entry.name);

    expect([...exports].sort()).toEqual([...EXPECTED_WASM_EXPORTS].sort());
    expect(exports).toContain('engine_commit_pattern');
    expect(exports).toContain('engine_update_grid');
    expect(exports).not.toContain('engine_set_measure_length');
    expect(exports).not.toContain('engine_set_bars');
    expect(exports).not.toContain('engine_set_step_units');
  });

  it('swing_05 exports no swing function', () => {
    const wasm = fs.readFileSync(path.resolve(__dirname, '../public/pkg/metrorig_audio_bg.wasm'));
    const exports = WebAssembly.Module.exports(new WebAssembly.Module(wasm)).map(entry => entry.name);

    expect(exports).toContain('engine_set_trainer');
    expect(exports).toContain('engine_restart_pattern');
    expect(exports).toContain('engine_load_take');
    expect(exports).not.toContain('engine_set_swing');
  });

  it('plays a step of the fourth bar', () => {
    const wasm = fs.readFileSync(path.resolve(__dirname, '../public/pkg/metrorig_audio_bg.wasm'));
    const engine = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports as any;
    const ptr = engine.engine_new(44100);

    const units = new Array(64).fill(12);
    const click = new Array(64).fill(1);
    expect(commitPattern(engine, ptr, 16, 4, units, { 0: click })).toBe(1);

    const size = 128;
    const left = engine.engine_alloc(size * 4);
    const right = engine.engine_alloc(size * 4);
    const bpmPtr = engine.engine_alloc(8);
    engine.engine_start(ptr);
    let lastTick = -1;
    let lastMask = 0;
    for (let block = 0; block < 3000; block++) {
      engine.engine_process(ptr, left, right, size);
      const packed = engine.engine_get_tick(ptr, bpmPtr);
      if (packed >= 0) {
        const index = packed & 0xFF;
        if (index >= lastTick) {
          lastTick = index;
          lastMask = packed >>> 8;
        }
      }
    }
    expect(lastTick).toBe(63);
    expect(lastMask).toBe(1 << 0);
  });

  it('tup_12 the shipped engine plays a triplet at thirds of a beat', () => {
    const wasm = fs.readFileSync(path.resolve(__dirname, '../public/pkg/metrorig_audio_bg.wasm'));
    const engine = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports as any;
    expect(engine.engine_commit_pattern).toBeTypeOf('function');
    const ptr = engine.engine_new(44100);
    engine.engine_set_click_mode(ptr, 1);
    const samplePtr = engine.engine_alloc(4);
    new Float32Array(engine.memory.buffer, samplePtr, 1)[0] = 1;
    engine.engine_load_sample(ptr, 0, samplePtr, samplePtr, 1);

    // 4/4 at 120 BPM, beat 2 a triplet: 15 cells, a click on each triplet cell
    const units = [12, 12, 12, 12, 16, 16, 16, 12, 12, 12, 12, 12, 12, 12, 12];
    const click = [0, 0, 0, 0, 2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0];
    expect(commitPattern(engine, ptr, 16, 1, units, { 0: click })).toBe(1);

    const size = 128;
    const left = engine.engine_alloc(size * 4);
    const right = engine.engine_alloc(size * 4);
    const onsets: number[] = [];
    engine.engine_start(ptr);
    for (let block = 0; block < 44100 / size; block++) {
      engine.engine_process(ptr, left, right, size);
      new Float32Array(engine.memory.buffer, left, size).forEach((sample, i) => { if (sample !== 0) onsets.push(block * size + i); });
    }
    // 0.5 s, 0.6667 s and 0.8333 s into the bar, within 1 sample
    const ideal = [22050, 29400, 36750];
    expect(onsets).toHaveLength(3);
    onsets.forEach((onset, k) => expect(Math.abs(onset - ideal[k])).toBeLessThanOrEqual(1));
  });

  it('deep_08 shipped WASM reports active sounding tracks during deferred mid-beat tuplet commit', () => {
    const wasm = fs.readFileSync(path.resolve(__dirname, '../public/pkg/metrorig_audio_bg.wasm'));
    const engine = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports as any;
    const ptr = engine.engine_new(44100);
    engine.engine_set_bpm(ptr, 120);

    const straight = new Array(16).fill(12);
    const kick = [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0];
    const hat = [0, 0, 0, 0, 2, 2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0];
    expect(commitPattern(engine, ptr, 16, 1, straight, { 1: kick, 3: hat })).toBe(1);

    const size = 128;
    const left = engine.engine_alloc(size * 4);
    const right = engine.engine_alloc(size * 4);
    const bpmPtr = engine.engine_alloc(8);
    const collect = (frames: number) => {
      const ticks: { index: number; mask: number }[] = [];
      for (let done = 0; done < frames; done += size) {
        engine.engine_process(ptr, left, right, size);
        const packed = engine.engine_get_tick(ptr, bpmPtr);
        if (packed >= 0) ticks.push({ index: packed & 0xFF, mask: packed >>> 8 });
      }
      return ticks;
    };

    engine.engine_start(ptr);
    const before = collect(30000);
    expect(before.at(-1)).toEqual({ index: 5, mask: (1 << 1) | (1 << 3) });

    // Mid-beat 2 commit to triplet moving hits exclusively to snare (2) + ride (5)
    const triplet = [12, 12, 12, 12, 16, 16, 16, 12, 12, 12, 12, 12, 12, 12, 12];
    const snare = new Array(15).fill(1);
    const ride = new Array(15).fill(2);
    expect(commitPattern(engine, ptr, 16, 1, triplet, { 2: snare, 5: ride })).toBe(1);

    const after = collect(40000);
    // Remaining cells of beat 2 keep old sounding mask (tracks 1 + 3), then beat 3 promotes new tracks (2 + 5)
    expect(after[0]).toEqual({ index: 6, mask: (1 << 1) | (1 << 3) });
    expect(after[1]).toEqual({ index: 7, mask: (1 << 1) | (1 << 3) });
    expect(after[2]).toEqual({ index: 7, mask: (1 << 2) | (1 << 5) });
  });

  it('kit_02 plays the last track of the kit', () => {
    const wasm = fs.readFileSync(path.resolve(__dirname, '../public/pkg/metrorig_audio_bg.wasm'));
    const engine = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports as any;
    const ptr = engine.engine_new(44100);

    const samplePtr = engine.engine_alloc(4);
    new Float32Array(engine.memory.buffer, samplePtr, 1)[0] = 1;
    engine.engine_load_sample(ptr, 10, samplePtr, samplePtr, 1);

    const gridPtr = engine.engine_alloc(32);
    new Uint8Array(engine.memory.buffer, gridPtr, 32)[0] = 2;
    engine.engine_update_grid(ptr, 10, gridPtr, 32);

    const left = engine.engine_alloc(16);
    const right = engine.engine_alloc(16);
    engine.engine_start(ptr);
    engine.engine_process(ptr, left, right, 4);
    expect(new Float32Array(engine.memory.buffer, left, 4)[0]).toBeCloseTo(0.9);
  });

  it('plays a take on track 12', () => {
    const wasm = fs.readFileSync(path.resolve(__dirname, '../public/pkg/metrorig_audio_bg.wasm'));
    const engine = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports as any;
    const ptr = engine.engine_new(44100);

    const samplePtr = engine.engine_alloc(4);
    const sample = new Float32Array(engine.memory.buffer, samplePtr, 1);
    [0.25, 0.5, 0.75].forEach((level, dynamic) => {
      sample[0] = level;
      engine.engine_load_take(ptr, 12, dynamic, 0, samplePtr, samplePtr, 1);
    });

    const gridPtr = engine.engine_alloc(32);
    new Uint8Array(engine.memory.buffer, gridPtr, 32)[0] = 3; // A ghost
    engine.engine_update_grid(ptr, 12, gridPtr, 32);

    const left = engine.engine_alloc(16);
    const right = engine.engine_alloc(16);
    engine.engine_start(ptr);
    engine.engine_process(ptr, left, right, 4);
    expect(new Float32Array(engine.memory.buffer, left, 4)[0]).toBe(0.25);
  });

  // Timbre ids, as PAD_TIMBRES orders them
  const NEW_AGE = 1;
  const ORCHESTRA = 2;
  const SWEEP = 3;
  const ANALOG = 4;

  // The loudest sample of each channel over some blocks, as the worklet renders them
  function padRenderer() {
    const wasm = fs.readFileSync(path.resolve(__dirname, '../public/pkg/metrorig_audio_bg.wasm'));
    const engine = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports as any;
    const ptr = engine.engine_new(44100);
    const size = 128;
    const left = engine.engine_alloc(size * 4);
    const right = engine.engine_alloc(size * 4);

    const render = (seconds: number) => {
      const peaks = [0, 0];
      for (let block = 0; block < seconds * 44100 / size; block++) {
        engine.engine_process(ptr, left, right, size);
        [left, right].forEach((channel, index) => {
          for (const sample of new Float32Array(engine.memory.buffer, channel, size)) {
            peaks[index] = Math.max(peaks[index], Math.abs(sample));
          }
        });
      }
      return peaks;
    };
    return { engine, ptr, render };
  }

  it('pad_23 renders while stopped', () => {
    const { engine, ptr, render } = padRenderer();
    expect(render(0.1)).toEqual([0, 0]);

    engine.engine_pad_play(ptr, 48, 52, 55, 59, 62, 0, 0, 5, NEW_AGE);
    render(2);

    const [left, right] = render(1);
    expect(left).toBeGreaterThan(0.003);
    expect(right).toBeGreaterThan(0.003);
    expect(left).toBeLessThanOrEqual(1);
    expect(right).toBeLessThanOrEqual(1);
  });

  it('pad_42 follows the shipped volume, and stop fades to silence', () => {
    const { engine, ptr, render } = padRenderer();
    engine.engine_pad_play(ptr, 48, 52, 55, 0, 0, 0, 0, 3, NEW_AGE);
    render(2);

    engine.engine_pad_set_volume(ptr, 0);
    render(0.1);
    expect(render(0.1)).toEqual([0, 0]);

    engine.engine_pad_set_volume(ptr, 1);
    render(0.1);
    expect(render(0.5)[0]).toBeGreaterThan(0.003);

    engine.engine_pad_stop(ptr);
    render(30);
    expect(render(0.1)).toEqual([0, 0]);
  });

  it('pad_17 layers a sample through the shipped load', () => {
    const synthAlone = padRenderer();
    synthAlone.engine.engine_pad_play(synthAlone.ptr, 48, 52, 55, 0, 0, 0, 0, 3, NEW_AGE);
    synthAlone.render(2);
    const [synthPeak] = synthAlone.render(1);

    const { engine, ptr, render } = padRenderer();
    const frames = 4000;
    const samplePtr = engine.engine_alloc(frames * 4);
    new Float32Array(engine.memory.buffer, samplePtr, frames).forEach((_, frame, sample) => {
      sample[frame] = frame % 40 < 20 ? 0.5 : -0.5;
    });
    engine.engine_pad_load(ptr, NEW_AGE, 48, 0, frames - 1, samplePtr, samplePtr, frames);
    engine.engine_pad_play(ptr, 48, 52, 55, 0, 0, 0, 0, 3, NEW_AGE);
    render(2);

    expect(render(1)[0]).toBeGreaterThan(synthPeak * 1.5);
  });

  describe('Timbres', () => {
    const frames = 4000;

    // A renderer with one file of the given height for each key, in the given timbre
    function withFile(timbre: number, height: number, keys = [48]) {
      const renderer = padRenderer();
      const { engine, ptr } = renderer;
      const samplePtr = engine.engine_alloc(frames * 4);
      new Float32Array(engine.memory.buffer, samplePtr, frames).forEach((_, frame, sample) => {
        sample[frame] = frame % 40 < 20 ? height : -height;
      });
      keys.forEach(key => engine.engine_pad_load(ptr, timbre, key, 0, frames - 1, samplePtr, samplePtr, frames));
      return renderer;
    }

    const heldPeak = ({ engine, ptr, render }: ReturnType<typeof padRenderer>, timbre: number) => {
      engine.engine_pad_play(ptr, 24, 36, 48, 52, 55, 59, 62, 7, timbre);
      render(2);
      return render(1)[0];
    };

    it('a file sounds only in its own timbre', () => {
      const elsewhere = heldPeak(withFile(SWEEP, 0.5), NEW_AGE);
      const synthAlone = heldPeak(padRenderer(), NEW_AGE);
      expect(elsewhere).toBe(synthAlone);
      expect(heldPeak(withFile(SWEEP, 0.5), SWEEP)).toBeGreaterThan(synthAlone * 1.5);
    });

    it('Orchestra sounds its files with no synth, and a synth with none', () => {
      const orchestraKeys = Array.from({ length: 13 }, (_, file) => 23 + file * 4);
      expect(heldPeak(withFile(ORCHESTRA, 0, orchestraKeys), ORCHESTRA)).toBe(0);
      expect(heldPeak(padRenderer(), ORCHESTRA)).toBeGreaterThan(0.003);
    });

    it('Analog takes no file', () => {
      expect(heldPeak(withFile(ANALOG, 0.5), ANALOG)).toBe(heldPeak(padRenderer(), ANALOG));
    });
  });
});
