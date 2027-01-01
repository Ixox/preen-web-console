import { describe, expect, it } from 'vitest';
import {
  FRAME_SIZE,
  cleanWavetableName,
  convertWavetable,
  detectFrameSize,
  frameSizeChoices,
  planUpload,
  proposeWavetableName,
  readWavetable,
} from '../wavetable';

interface WavOptions {
  channels?: number[][];
  float?: boolean;
  bits?: number;
  clm?: string;
  clmFirst?: boolean;
}

function chunk(id: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + body.length + (body.length & 1));
  for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, body.length, true);
  out.set(body, 8);
  return out;
}

function makeWav({ channels = [[]], float = true, bits = 32, clm, clmFirst }: WavOptions): ArrayBuffer {
  const fmt = new DataView(new ArrayBuffer(16));
  fmt.setUint16(0, float ? 3 : 1, true);
  fmt.setUint16(2, channels.length, true);
  fmt.setUint32(4, 44100, true);
  fmt.setUint16(14, bits, true);
  const bytes = bits / 8;
  const length = channels[0].length;
  const data = new DataView(new ArrayBuffer(length * channels.length * bytes));
  for (let i = 0; i < length; i++) {
    channels.forEach((channel, c) => {
      const p = (i * channels.length + c) * bytes;
      const v = channel[i];
      if (float) {
        if (bits === 64) data.setFloat64(p, v, true);
        else data.setFloat32(p, v, true);
      } else if (bits === 8) {
        data.setUint8(p, Math.round(v * 127) + 128);
      } else {
        const int = Math.round(v * (2 ** (bits - 1) - 1));
        for (let b = 0; b < bytes; b++) data.setUint8(p + b, (int >> (8 * b)) & 0xff);
      }
    });
  }
  const clmChunk = clm ? [chunk('clm ', new TextEncoder().encode(clm))] : [];
  const dataChunk = chunk('data', new Uint8Array(data.buffer));
  const chunks = [
    chunk('fmt ', new Uint8Array(fmt.buffer)),
    ...(clmFirst ? [...clmChunk, dataChunk] : [dataChunk, ...clmChunk]),
  ];
  const size = chunks.reduce((sum, c) => sum + c.length, 4);
  const out = new Uint8Array(8 + size);
  out.set(new TextEncoder().encode('RIFF'), 0);
  new DataView(out.buffer).setUint32(4, size, true);
  out.set(new TextEncoder().encode('WAVE'), 8);
  let offset = 12;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out.buffer;
}

const sine = (length: number, gain = 1, harmonic = 1): number[] =>
  Array.from({ length }, (_, i) => gain * Math.sin((2 * Math.PI * harmonic * i) / length));

/** Level of a harmonic in a frame: tells how much of a source frame is there. */
function level(frame: ArrayLike<number>, harmonic = 1): number {
  let re = 0;
  let im = 0;
  for (let i = 0; i < frame.length; i++) {
    const angle = (2 * Math.PI * harmonic * i) / frame.length;
    re += frame[i] * Math.cos(angle);
    im += frame[i] * Math.sin(angle);
  }
  return (2 * Math.hypot(re, im)) / frame.length;
}

const convert = (buffer: ArrayBuffer) => {
  const source = readWavetable(buffer);
  return convertWavetable(source.samples, detectFrameSize(source)!);
};

const thrownCode = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return undefined;
};

describe('readWavetable', () => {
  it('finds a clm chunk before or after data', () => {
    for (const clmFirst of [true, false]) {
      const wav = makeWav({ channels: [sine(64 * 256)], clm: '<!>256 10000000 wavetable', clmFirst });
      expect(readWavetable(wav).clmFrameSize).toBe(256);
    }
  });

  it('keeps the left channel of a stereo file', () => {
    const left = sine(2048);
    const { samples } = readWavetable(makeWav({ channels: [left, left.map((v) => -v)] }));
    expect(samples).toHaveLength(2048);
    expect(samples[512]).toBeCloseTo(1);
  });

  it('does not clamp float samples', () => {
    expect(Math.max(...readWavetable(makeWav({ channels: [sine(2048, 2)] })).samples)).toBeCloseTo(2);
  });

  it('reads all the sample formats', () => {
    const formats = [[false, 8], [false, 16], [false, 24], [false, 32], [true, 32], [true, 64]] as const;
    for (const [float, bits] of formats) {
      const { samples } = readWavetable(makeWav({ channels: [sine(2048)], float, bits }));
      expect(samples[512]).toBeCloseTo(1, 1);
      expect(samples[1536]).toBeCloseTo(-1, 1);
    }
  });

  it('refuses short files and files that are not WAV', () => {
    expect(thrownCode(() => readWavetable(makeWav({ channels: [sine(15)] })))).toBe('tooShort');
    expect(thrownCode(() => readWavetable(new ArrayBuffer(100)))).toBe('unsupported');
  });
});

describe('detectFrameSize', () => {
  const detect = (length: number, clmFrameSize: number | null = null) =>
    detectFrameSize({ samples: new Float32Array(length), clmFrameSize });

  it('applies the rules in order', () => {
    expect(detect(8192, 256)).toBe(256);
    expect(detect(600)).toBe(600);
    expect(detect(4096)).toBe(2048);
    expect(detect(5000)).toBeNull();
  });

  it('ignores a clm size that does not fit the file', () => {
    expect(detect(4096, 0)).toBe(2048);
    expect(detect(4096, 100000)).toBe(2048);
  });

  it('offers only sizes that fit, with the detected one', () => {
    expect(frameSizeChoices({ samples: new Float32Array(600), clmFrameSize: null })).toEqual([256, 512, 600]);
  });
});

describe('convertWavetable', () => {
  it('reduces 256 frames to 24 like the synth', () => {
    // Frame n has the level n + 1.
    const samples = Array.from({ length: 256 }, (_, n) => sine(2048, n + 1)).flat();
    const { frames, wav, sourceFrames } = convert(makeWav({ channels: [samples] }));
    expect(sourceFrames).toBe(256);
    expect(wav).toHaveLength(98348);
    expect(frames).toHaveLength(24);
    expect(level(frames[0]) * 256).toBeCloseTo(1, 3);
    expect(level(frames[1]) * 256).toBeCloseTo((21 / 23) * 12 + (2 / 23) * 13, 3);
    expect(level(frames[23]) * 256).toBeCloseTo(256, 3);
  });

  it('keeps 24 frames or fewer as they are', () => {
    for (const [count, size] of [[24, 98348], [4, 16428]]) {
      const samples = Array.from({ length: count }, (_, n) => sine(2048, 1, n + 1)).flat();
      const { frames, wav } = convert(makeWav({ channels: [samples] }));
      expect(wav).toHaveLength(size);
      frames.forEach((frame, n) => expect(level(frame, n + 1)).toBeCloseTo(1, 3));
    }
  });

  it('resamples a single cycle of any length without an edge', () => {
    for (const length of [600, 601, 256, 17]) {
      const { frames, wav } = convert(makeWav({ channels: [sine(length)] }));
      expect(wav).toHaveLength(4140);
      const expected = sine(FRAME_SIZE);
      const gain = 1 / Math.max(...expected);
      frames[0].forEach((v, i) => expect(Math.abs(v - expected[i] * gain)).toBeLessThan(1e-3));
    }
  });

  it('removes the harmonics that do not fit from a 4096 frame', () => {
    const high = sine(4096, 1, 1500);
    const { frames } = convertWavetable(Float32Array.from(sine(4096), (v, i) => v + high[i]), 4096);
    expect(level(frames[0], 1)).toBeCloseTo(1, 3);
    expect(level(frames[0], 2048 - 1500)).toBeCloseTo(0, 3);
  });

  it('uses the clm frame size', () => {
    const samples = Array.from({ length: 64 }, () => sine(256)).flat();
    const { frames, sourceFrames } = convert(makeWav({ channels: [samples], clm: '<!>256 ' }));
    expect(sourceFrames).toBe(64);
    expect(frames).toHaveLength(24);
    expect(level(frames[5], 1)).toBeCloseTo(1, 3);
  });

  it('applies one gain to the whole table, and removes DC', () => {
    const samples = [...sine(2048, 2), ...sine(2048, 0.5).map((v) => v + 0.3)];
    const { frames } = convert(makeWav({ channels: [samples] }));
    expect(level(frames[0])).toBeCloseTo(1, 3);
    expect(level(frames[1])).toBeCloseTo(0.25, 3);
    expect(frames[1].reduce((a, b) => a + b, 0) / 2048).toBeCloseTo(0, 6);
  });

  it('writes a 16-bit mono WAV at full level', () => {
    const { wav } = convert(makeWav({ channels: [sine(2048, 2)] }));
    const view = new DataView(wav.buffer);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(4096);
    expect(view.getInt16(44 + 512 * 2, true)).toBe(32767);
  });

  it('refuses a silent file, even with DC', () => {
    for (const value of [0, 0.3]) {
      const wav = makeWav({ channels: [new Array<number>(2048).fill(value)] });
      expect(thrownCode(() => convert(wav))).toBe('silent');
    }
  });
});

describe('names', () => {
  it('cleans names and allows an empty one while typing', () => {
    expect(cleanWavetableName('Basic shapes')).toBe('BASIC_SH');
    expect(cleanWavetableName('')).toBe('');
  });

  it('proposes different names for files that are the same once cut', () => {
    expect(proposeWavetableName('Analog Saw.wav', [])).toBe('ANALOG_S');
    expect(proposeWavetableName('Analog Sqr.wav', ['ANALOG_S'])).toBe('ANALOG_2');
    expect(proposeWavetableName('Analog Sin.wav', ['ANALOG_S', 'ANALOG_2'])).toBe('ANALOG_3');
  });
});

describe('planUpload', () => {
  const entry = (name: string) => ({ name, size: 1, isDir: false });
  const many = (count: number) => Array.from({ length: count }, (_, i) => entry(`T${i}.WAV`));

  it('finds the files to replace whatever the case', () => {
    expect(planUpload([entry('pad.wav')], ['PAD', 'BASS'])).toEqual({
      replaced: ['PAD'],
      total: 2,
      tooMany: false,
    });
  });

  it('refuses to go over 64 files, but lets replace one', () => {
    expect(planUpload(many(63), ['NEW']).tooMany).toBe(false);
    expect(planUpload(many(64), ['NEW']).tooMany).toBe(true);
    expect(planUpload(many(64), ['T3']).tooMany).toBe(false);
  });

  it('does not count the files that the synth ignores', () => {
    expect(planUpload([...many(63), entry('README.TXT'), entry('LONGNAME1.WAV')], ['NEW']).tooMany).toBe(false);
  });
});
