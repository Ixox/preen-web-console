/**
 * Wavetable conversion for PreenWave, the wavetable engine of the preenfm3.
 *
 * Any uncompressed WAV wavetable (Serum, Vital, single cycles…) is turned into
 * the file the synth reads best: 16-bit mono, 1 to 24 frames of 2048 samples.
 */
import { fft } from '../serial/fft';
import type { DirEntry } from '../serial/preenfm3Parse';
import { encodeMonoWav, sanitizeSampleFileName } from '../rompler/sampleOps';

export const WAVETABLE_DIR = '0:/pfm3/wavetbl';
/** The synth lists at most this many files. */
export const MAX_WAVETABLE_FILES = 64;
export const FRAME_SIZE = 2048;
/** The synth always builds a table of 24 frames. */
export const MAX_FRAMES = 24;
export const FRAME_SIZE_CHOICES = [256, 512, 1024, 2048, 4096];

const MIN_SAMPLES = 16;
/** Above this, a `clm ` chunk is not believed. */
const MAX_SOURCE_FRAME = 8192;
/** Ignored by the synth. */
const FILE_SAMPLE_RATE = 44100;

const WAVE_FORMAT_PCM = 1;
const WAVE_FORMAT_IEEE_FLOAT = 3;
const WAVE_FORMAT_EXTENSIBLE = 0xfffe;

export type WavetableErrorCode = 'unsupported' | 'tooShort' | 'silent';

export class WavetableError extends Error {
  readonly code: WavetableErrorCode;

  constructor(code: WavetableErrorCode) {
    super(code);
    this.name = 'WavetableError';
    this.code = code;
  }
}

export interface WavetableSource {
  /** First channel, not clamped: some wavetables go above 1. */
  samples: Float32Array;
  /** Frame size declared by a `clm ` chunk, if any. */
  clmFrameSize: number | null;
}

export interface ConvertedWavetable {
  /** Number of complete frames in the source. */
  sourceFrames: number;
  /** 1 to 24 frames of 2048 samples, leveled. */
  frames: Float64Array[];
  wav: Uint8Array;
}

function ascii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += String.fromCharCode(view.getUint8(offset + i));
  return out;
}

function sampleReader(view: DataView, format: number, bits: number): ((p: number) => number) | null {
  if (format === WAVE_FORMAT_IEEE_FLOAT) {
    if (bits === 32) return (p) => view.getFloat32(p, true);
    if (bits === 64) return (p) => view.getFloat64(p, true);
  } else if (format === WAVE_FORMAT_PCM) {
    // 8-bit WAV is unsigned, centered at 128.
    if (bits === 8) return (p) => (view.getUint8(p) - 128) / 128;
    if (bits === 16) return (p) => view.getInt16(p, true) / 32768;
    if (bits === 24) return (p) => (view.getUint16(p, true) + view.getInt8(p + 2) * 65536) / 8388608;
    if (bits === 32) return (p) => view.getInt32(p, true) / 2147483648;
  }
  return null;
}

/**
 * Read the first channel of an uncompressed WAV and its `clm ` chunk, which can
 * be before or after `data`. Throws a `WavetableError` for anything else.
 */
export function readWavetable(buffer: ArrayBuffer): WavetableSource {
  const view = new DataView(buffer);
  const end = buffer.byteLength;
  if (end < 12 || ascii(view, 0, 4) !== 'RIFF' || ascii(view, 8, 4) !== 'WAVE') {
    throw new WavetableError('unsupported');
  }

  let fmt: { format: number; channels: number; bits: number } | null = null;
  let data: { offset: number; length: number } | null = null;
  let clmFrameSize: number | null = null;

  for (let offset = 12; offset + 8 <= end; ) {
    const id = ascii(view, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    const available = Math.min(size, end - body);
    if (id === 'fmt ' && !fmt && available >= 16) {
      const tag = view.getUint16(body, true);
      fmt = {
        // The real format of an "extensible" file is at the start of its GUID.
        format: tag === WAVE_FORMAT_EXTENSIBLE && available >= 26 ? view.getUint16(body + 24, true) : tag,
        channels: view.getUint16(body + 2, true),
        bits: view.getUint16(body + 14, true),
      };
    } else if (id === 'data' && !data) {
      data = { offset: body, length: available };
    } else if (id === 'clm ') {
      const match = ascii(view, body, Math.min(available, 64)).match(/<!>\s*(\d+)/);
      if (match) clmFrameSize = Number(match[1]);
    }
    offset = body + size + (size & 1);
  }

  const read = fmt && sampleReader(view, fmt.format, fmt.bits);
  if (!fmt || !data || !read || fmt.channels < 1) throw new WavetableError('unsupported');

  const stride = (fmt.bits / 8) * fmt.channels;
  const samples = new Float32Array(Math.floor(data.length / stride));
  for (let i = 0; i < samples.length; i++) {
    const v = read(data.offset + i * stride);
    samples[i] = Number.isFinite(v) ? v : 0;
  }
  if (samples.length < MIN_SAMPLES) throw new WavetableError('tooShort');
  return { samples, clmFrameSize };
}

/** Frame size of the source, or `null` when only the user can tell. */
export function detectFrameSize({ samples, clmFrameSize }: WavetableSource): number | null {
  const length = samples.length;
  if (
    clmFrameSize !== null &&
    clmFrameSize >= MIN_SAMPLES &&
    clmFrameSize <= Math.min(length, MAX_SOURCE_FRAME)
  ) {
    return clmFrameSize;
  }
  if (length <= FRAME_SIZE) return length;
  return length % FRAME_SIZE === 0 ? FRAME_SIZE : null;
}

/** Frame sizes the user can choose for a source, the detected one included. */
export function frameSizeChoices(source: WavetableSource): number[] {
  const sizes = new Set(FRAME_SIZE_CHOICES.filter((size) => size <= source.samples.length));
  const detected = detectFrameSize(source);
  if (detected !== null) sizes.add(detected);
  return [...sizes].sort((a, b) => a - b);
}

/** Same interpolation as the synth, so the sound is the same as the original. */
function pickFrames(samples: Float32Array, frameSize: number, count: number): Float64Array[] {
  const source = (frame: number) => samples.subarray(frame * frameSize, (frame + 1) * frameSize);
  if (count <= MAX_FRAMES) {
    return Array.from({ length: count }, (_, f) => Float64Array.from(source(f)));
  }
  return Array.from({ length: MAX_FRAMES }, (_, f) => {
    const place = (f * (count - 1)) / (MAX_FRAMES - 1);
    const first = Math.floor(place);
    const part = place - first;
    const out = Float64Array.from(source(first));
    if (part > 0) {
      const next = source(first + 1);
      for (let i = 0; i < frameSize; i++) out[i] = (1 - part) * out[i] + part * next[i];
    }
    return out;
  });
}

/** DFT bins 1 to `last` of a frame of any length. */
function harmonics(frame: Float64Array, last: number): { re: number[]; im: number[] } {
  const n = frame.length;
  if ((n & (n - 1)) === 0) {
    const re = Array.from(frame);
    const im = new Array<number>(n).fill(0);
    fft(re, im);
    return { re, im };
  }
  const cos = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * i) / n));
  const sin = Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * i) / n));
  const re = new Array<number>(last + 1).fill(0);
  const im = new Array<number>(last + 1).fill(0);
  for (let k = 1; k <= last; k++) {
    let phase = 0;
    for (let i = 0; i < n; i++) {
      re[k] += frame[i] * cos[phase];
      im[k] -= frame[i] * sin[phase];
      phase += k;
      if (phase >= n) phase -= n;
    }
  }
  return { re, im };
}

/** Resample one cycle to 2048 samples by harmonics: a frame is a loop. */
function resampleFrame(frame: Float64Array): Float64Array {
  if (frame.length === FRAME_SIZE) return frame;
  const last = Math.min(Math.ceil(frame.length / 2), FRAME_SIZE / 2) - 1;
  const bins = harmonics(frame, last);
  const re = new Array<number>(FRAME_SIZE).fill(0);
  const im = new Array<number>(FRAME_SIZE).fill(0);
  const scale = FRAME_SIZE / frame.length;
  for (let k = 1; k <= last; k++) {
    re[k] = re[FRAME_SIZE - k] = bins.re[k] * scale;
    im[k] = bins.im[k] * scale;
    im[FRAME_SIZE - k] = -im[k];
  }
  fft(re, im, true);
  return Float64Array.from(re);
}

/** Remove the DC of each frame, then apply one single gain to the whole table. */
function levelFrames(frames: Float64Array[]): Float64Array[] {
  let peak = 0;
  const centered = frames.map((frame) => {
    const mean = frame.reduce((sum, v) => sum + v, 0) / frame.length;
    return frame.map((v) => {
      const out = v - mean;
      peak = Math.max(peak, Math.abs(out));
      return out;
    });
  });
  if (peak < 1e-9) throw new WavetableError('silent');
  return centered.map((frame) => frame.map((v) => v / peak));
}

export function convertWavetable(samples: Float32Array, frameSize: number): ConvertedWavetable {
  const sourceFrames = Math.floor(samples.length / frameSize);
  if (sourceFrames < 1) throw new WavetableError('tooShort');
  const frames = levelFrames(pickFrames(samples, frameSize, sourceFrames).map(resampleFrame));
  const { wav } = encodeMonoWav(
    frames.flatMap((frame) => Array.from(frame)),
    FILE_SAMPLE_RATE,
  );
  return { sourceFrames, frames, wav };
}

// ── File names ───────────────────────────────────────────────────────────────

/** Keep only the characters the synth accepts. Can return an empty string. */
export function cleanWavetableName(name: string): string {
  return name.trim() ? sanitizeSampleFileName(name) : '';
}

/** Name proposed for a file, different from the ones in `taken`. */
export function proposeWavetableName(fileName: string, taken: string[]): string {
  const base = cleanWavetableName(fileName.replace(/\.[^.]*$/, '')) || 'TABLE';
  let name = base;
  for (let n = 2; taken.includes(name); n++) {
    name = base.slice(0, 8 - String(n).length) + n;
  }
  return name;
}

export function wavetablePath(name: string): string {
  return `${WAVETABLE_DIR}/${name}.WAV`;
}

export function isWavFile(entry: DirEntry): boolean {
  return !entry.isDir && /\.wav$/i.test(entry.name);
}

/** True when the synth shows the file: it ignores base names over 8 characters. */
export function isListedBySynth(entry: DirEntry): boolean {
  return !entry.isDir && /^[^.]{1,8}\.(wav|WAV)$/.test(entry.name);
}

export interface UploadPlan {
  /** Names already on the card. */
  replaced: string[];
  /** Number of files the synth would list after the upload. */
  total: number;
  tooMany: boolean;
}

export function planUpload(entries: DirEntry[], names: string[]): UploadPlan {
  const onCard = new Set(entries.map((e) => e.name.toUpperCase()));
  const replaced = names.filter((name) => onCard.has(`${name}.WAV`));
  const added = names.length - replaced.length;
  const total = entries.filter(isListedBySynth).length + added;
  return { replaced, total, tooMany: added > 0 && total > MAX_WAVETABLE_FILES };
}
