/**
 * Parser for the firmware `sdbench` command. Every value carries its unit, so
 * the patterns match on labels instead of field positions.
 *
 *   SDBENCH start: 3072 KB, chunk 4.0 KB, file 0:/SB3F2A1C.BIN
 *   W 128 KB/3072 KB in 118 ms (1085 KB/s)
 *   R 3072 KB/3072 KB in 2540 ms (1209 KB/s, +96 vs write)
 *   SDBENCH write 3072 KB in 2760 ms (1113 KB/s)
 *   SDBENCH crc ok, chunk 4.0 KB
 *   SDBENCH worst chunk: write 9 ms, read 7 ms; slow chunks (>=40 ms): 0 write, 0 read
 */

export type SdBenchDir = 'write' | 'read';

export interface SdBenchStart {
  kind: 'start';
  totalKb: number;
  chunkKb: number;
  file: string;
}

export interface SdBenchProgress {
  kind: 'progress';
  dir: SdBenchDir;
  doneKb: number;
  totalKb: number;
  ms: number;
  rateKb: number;
  /** Read pass only: read rate minus the final write average. */
  vsWrite?: number;
}

export interface SdBenchPhase {
  kind: 'phase';
  dir: SdBenchDir;
  kb: number;
  ms: number;
  rateKb: number;
  /** Read pass only: read rate minus the final write average. */
  vsWrite?: number;
}

export interface SdBenchCrc {
  kind: 'crc';
  ok: boolean;
  chunkKb: number;
}

export interface SdBenchWorst {
  kind: 'worst';
  writeMs: number;
  readMs: number;
  slowWrite: number;
  slowRead: number;
}

export interface SdBenchError {
  kind: 'error';
  message: string;
}

export type SdBenchEvent =
  | SdBenchStart
  | SdBenchProgress
  | SdBenchPhase
  | SdBenchCrc
  | SdBenchWorst
  | SdBenchError;

const NUM = String.raw`(\d+(?:\.\d+)?)`;
/** Signed value: ASCII or typographic minus, optional plus. */
const SIGNED = String.raw`([+\-\u2212]\d+(?:\.\d+)?)`;
/** Optional ", +96 vs write" suffix, present on read lines. */
const VS_WRITE = String.raw`(?:,\s*${SIGNED}\s*vs write)?`;

const START_RE = new RegExp(`^SDBENCH start:\\s*${NUM} KB,\\s*chunk\\s*${NUM} KB,\\s*file\\s*(\\S+)`, 'i');
const PROGRESS_RE = new RegExp(
  `^([WR])\\s+${NUM} KB/${NUM} KB in ${NUM} ms \\(${NUM} KB/s${VS_WRITE}\\)`,
  'i',
);
// The read summary carries the same "vs write" suffix as the R progress lines.
const PHASE_RE = new RegExp(
  `^SDBENCH\\s+(write|read)\\s+${NUM} KB in ${NUM} ms \\(${NUM} KB/s${VS_WRITE}\\)`,
  'i',
);
const CRC_RE = new RegExp(`^SDBENCH crc\\s+(ok|fail\\w*),\\s*chunk\\s*${NUM} KB`, 'i');
const WORST_RE = new RegExp(
  `^SDBENCH worst chunk:\\s*write\\s*${NUM} ms,\\s*read\\s*${NUM} ms;\\s*` +
    `slow chunks \\(>=40 ms\\):\\s*${NUM} write,\\s*${NUM} read`,
  'i',
);
const ERROR_RE = /^ERR\s+(.*)$/i;

/** Direction from the `W`/`R` prefix or the `write`/`read` word. */
function dirOf(value: string): SdBenchDir {
  return /^(w|write)/i.test(value.trim()) ? 'write' : 'read';
}

export function parseSdBenchLine(raw: string): SdBenchEvent | null {
  const line = raw.trim();
  if (!line) return null;

  const error = ERROR_RE.exec(line);
  if (error) return { kind: 'error', message: `ERR ${error[1]}` };

  const start = START_RE.exec(line);
  if (start) {
    return {
      kind: 'start',
      totalKb: Number(start[1]),
      chunkKb: Number(start[2]),
      file: start[3],
    };
  }

  const progress = PROGRESS_RE.exec(line);
  if (progress) {
    const event: SdBenchProgress = {
      kind: 'progress',
      dir: dirOf(progress[1]),
      doneKb: Number(progress[2]),
      totalKb: Number(progress[3]),
      ms: Number(progress[4]),
      rateKb: Number(progress[5]),
    };
    const delta = progress[6];
    if (delta !== undefined) event.vsWrite = Number(delta.replace('\u2212', '-'));
    return event;
  }

  const phase = PHASE_RE.exec(line);
  if (phase) {
    const event: SdBenchPhase = {
      kind: 'phase',
      dir: dirOf(phase[1]),
      kb: Number(phase[2]),
      ms: Number(phase[3]),
      rateKb: Number(phase[4]),
    };
    const delta = phase[5];
    if (delta !== undefined) event.vsWrite = Number(delta.replace('\u2212', '-'));
    return event;
  }

  const crc = CRC_RE.exec(line);
  if (crc) {
    return { kind: 'crc', ok: crc[1].toLowerCase() === 'ok', chunkKb: Number(crc[2]) };
  }

  const worst = WORST_RE.exec(line);
  if (worst) {
    return {
      kind: 'worst',
      writeMs: Number(worst[1]),
      readMs: Number(worst[2]),
      slowWrite: Number(worst[3]),
      slowRead: Number(worst[4]),
    };
  }

  return null;
}

/** Everything the result box needs, accumulated from the streamed lines. */
export interface SdBenchSummary {
  writeRateKb: number | null;
  readRateKb: number | null;
  vsWrite: number | null;
  crcOk: boolean | null;
  chunkKb: number | null;
  worst: SdBenchWorst | null;
}

export function emptySdBenchSummary(): SdBenchSummary {
  return {
    writeRateKb: null,
    readRateKb: null,
    vsWrite: null,
    crcOk: null,
    chunkKb: null,
    worst: null,
  };
}

export function applySdBenchEvent(
  summary: SdBenchSummary,
  event: SdBenchEvent,
): SdBenchSummary {
  switch (event.kind) {
    case 'start':
      return { ...summary, chunkKb: event.chunkKb };
    case 'phase':
      return event.dir === 'write'
        ? { ...summary, writeRateKb: event.rateKb }
        : {
            ...summary,
            readRateKb: event.rateKb,
            vsWrite: event.vsWrite ?? summary.vsWrite,
          };
    case 'progress':
      return event.dir === 'read' && event.vsWrite !== undefined
        ? { ...summary, vsWrite: event.vsWrite }
        : summary;
    case 'crc':
      return { ...summary, crcOk: event.ok, chunkKb: event.chunkKb };
    case 'worst':
      return { ...summary, worst: event };
    default:
      return summary;
  }
}
